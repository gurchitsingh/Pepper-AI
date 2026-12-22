"""Save pipeline: retry once, fail cleanly, never leak config errors.

Runs on in-memory SQLite with the real models, so no Postgres/Redis is needed.
    python -m unittest tests.test_ingest_retry
"""

import os
import unittest
import uuid
from unittest import mock

os.environ["DATABASE_URL"] = "sqlite://"

from redis.exceptions import ConnectionError as RedisConnectionError
from rq import Queue
from rq.timeouts import JobTimeoutException
from sqlalchemy import ARRAY, create_engine
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import queue as app_queue
from app.database import Base
from app.ingestion import failures, tasks
from app.ingestion.common import IngestionError, IngestResult, Segment
from app.models.models import Chunk, SavedItem, Transcript, TranscriptSegment, User

@compiles(ARRAY, "sqlite")
def _array_on_sqlite(element, compiler, **kw):
    return "JSON"


GOOD = IngestResult(raw_text="hello world", title="T", segments=[Segment(0, 1, "hello world")])


class PipelineCase(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(engine)
        self.Session = sessionmaker(bind=engine, autoflush=False)
        for target, value in [
            ("app.ingestion.tasks.SessionLocal", self.Session),
            ("app.ingestion.failures.SessionLocal", self.Session),
            ("app.ingestion.tasks.embed_texts", lambda texts, input_type: [None] * len(texts)),
            ("app.ingestion.tasks.enqueue_recompute_folders", mock.DEFAULT),
            ("time.sleep", mock.DEFAULT),
        ]:
            patcher = mock.patch(target) if value is mock.DEFAULT else mock.patch(target, value)
            patched = patcher.start()
            self.addCleanup(patcher.stop)
            if target == "time.sleep":
                self.sleep = patched

        with self.Session() as db:
            user = User(email="a@b.co", username="a", hashed_password="x")
            db.add(user)
            db.flush()
            item = SavedItem(user_id=user.id, source_type="article", source_url="http://x", status="pending")
            db.add(item)
            db.commit()
            self.item_id = str(item.id)

    def run_job(self, *outcomes):
        handler = mock.Mock(side_effect=list(outcomes))
        with mock.patch.dict(tasks.HANDLERS, {"article": handler}):
            tasks.process_saved_item(self.item_id)
        return handler

    def item(self):
        with self.Session() as db:
            return db.get(SavedItem, uuid.UUID(self.item_id))

    def count(self, model):
        with self.Session() as db:
            return db.query(model).count()


class RetryTests(PipelineCase):
    def test_succeeds_on_second_attempt_after_a_pause(self):
        handler = self.run_job(IngestionError("blip"), GOOD)
        self.assertEqual(handler.call_count, 2)
        self.assertEqual(self.item().status, "ready")
        self.assertIsNone(self.item().failure_reason)
        self.sleep.assert_called_once_with(tasks.RETRY_DELAY_S)

    def test_fails_after_two_attempts_with_reason_and_server_log(self):
        with self.assertLogs("app.ingestion", level="ERROR"):
            handler = self.run_job(IngestionError("No readable text."), IngestionError("No readable text."))
        self.assertEqual(handler.call_count, 2)
        self.assertEqual(self.item().status, "failed")
        self.assertEqual(self.item().failure_reason, "No readable text.")

    def test_unexpected_error_is_not_shown_to_the_user(self):
        boom = RuntimeError("GROQ_API_KEY missing at C:\\app\\.env")
        self.run_job(boom, boom)
        self.assertEqual(self.item().failure_reason, failures.GENERIC_FAILURE)

    def test_error_while_storing_leaves_no_partial_rows(self):
        with mock.patch("app.ingestion.tasks.generate_title", side_effect=RuntimeError("db")):
            untitled = IngestResult(raw_text="hello", segments=GOOD.segments)
            self.run_job(untitled, untitled)
        self.assertEqual(self.item().status, "failed")
        self.assertEqual([self.count(m) for m in (Transcript, TranscriptSegment, Chunk)], [0, 0, 0])

    def test_job_timeout_is_not_retried(self):
        handler = self.run_job(JobTimeoutException("slow"), GOOD)
        self.assertEqual(handler.call_count, 1)
        self.assertEqual(self.item().status, "failed")

    def test_duplicate_job_for_a_ready_item_does_nothing(self):
        self.run_job(GOOD)
        handler = self.run_job(GOOD)
        handler.assert_not_called()
        self.assertEqual(self.count(Transcript), 1)


class EnqueueTests(PipelineCase):
    def enqueue(self, *outcomes):
        with mock.patch.object(Queue, "enqueue", side_effect=list(outcomes)) as base:
            app_queue.ingestion_queue.enqueue(tasks.process_saved_item, self.item_id)
        return base

    def test_retries_once(self):
        base = self.enqueue(RedisConnectionError("down"), None)
        self.assertEqual(base.call_count, 2)
        self.assertEqual(self.item().status, "pending")

    def test_marks_item_failed_instead_of_raising(self):
        down = RedisConnectionError("rediss://secret@host")
        with self.assertLogs("app.queue", level="ERROR"):
            self.enqueue(down, down)
        self.assertEqual(self.item().status, "failed")
        self.assertEqual(self.item().failure_reason, failures.QUEUE_FAILURE)


class UserMessageTests(unittest.TestCase):
    def test_config_errors_do_not_reach_the_user(self):
        from app.ingestion import document, media

        with mock.patch("shutil.which", return_value=None), mock.patch("os.path.exists", return_value=False):
            with self.assertRaises(IngestionError) as ocr:
                document._ensure_tesseract()
        with mock.patch.object(media, "GROQ_API_KEY", "k"), mock.patch.object(
            media, "DISABLE_LOCAL_WHISPER_FALLBACK", True
        ), mock.patch.object(media, "_transcribe_with_groq", side_effect=RuntimeError("401")):
            with self.assertRaises(IngestionError) as groq:
                media.transcribe_audio("a.wav")
        failed = mock.Mock(returncode=1, stderr="/srv/uploads/secret.mp4: Invalid data")
        with mock.patch("subprocess.run", return_value=failed):
            with self.assertRaises(IngestionError) as ffmpeg:
                media.extract_audio("a.mp4")
        with self.assertRaises(IngestionError) as missing:
            media.process_uploaded_file("/srv/uploads/gone.mp4")

        for caught in (ocr, groq, ffmpeg, missing):
            message = str(caught.exception)
            for leak in ("Tesseract", "Groq", "ffmpeg", "host", "/srv/", "PATH"):
                self.assertNotIn(leak, message)


if __name__ == "__main__":
    unittest.main()

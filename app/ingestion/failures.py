"""User-facing failure text and the one place that writes it.

Anything stored in failure_reason is shown in the UI, so it must never contain
config details (key names, paths, install hints). Log those instead.
"""
import uuid

from app.database import SessionLocal
from app.models.models import SavedItem

GENERIC_FAILURE = "Something went wrong while saving this. Please try again."
QUEUE_FAILURE = "We couldn't start processing this. Please try saving it again."
TIMEOUT_FAILURE = "This took too long to process. Please try again."


def mark_failed(saved_item_id: str, reason: str) -> None:
    db = SessionLocal()
    try:
        item = db.get(SavedItem, uuid.UUID(saved_item_id))
        if item is None:
            return
        item.status = "failed"
        item.failure_reason = reason[:1000]
        db.commit()
    finally:
        db.close()

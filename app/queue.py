import logging
import os
import time

from dotenv import load_dotenv
from redis import Redis
from redis.exceptions import RedisError
from rq import Queue

load_dotenv()

logger = logging.getLogger(__name__)

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
ENQUEUE_RETRY_DELAY_S = 3


class RetryingQueue(Queue):
    """Retries an enqueue once. If Redis is still unreachable, the request must
    not crash and leave a "pending" item nothing will ever process (which also
    blocks re-saving the URL) -- the item is marked failed instead.
    """

    def enqueue(self, f, *args, **kwargs):
        try:
            return super().enqueue(f, *args, **kwargs)
        except RedisError:
            logger.warning("Enqueue of %s failed, retrying once", f.__name__, exc_info=True)
        time.sleep(ENQUEUE_RETRY_DELAY_S)
        try:
            return super().enqueue(f, *args, **kwargs)
        except RedisError:
            logger.exception("Enqueue of %s %s failed twice, giving up", f.__name__, args)

        if f.__name__ == "process_saved_item":
            # imported here: the ingestion package imports this module
            from app.ingestion.failures import QUEUE_FAILURE, mark_failed

            mark_failed(args[0], QUEUE_FAILURE)
        return None


redis_conn = Redis.from_url(REDIS_URL, socket_connect_timeout=5)
# RQ's default job timeout is 180s, too short for two ingestion attempts.
ingestion_queue = RetryingQueue("ingestion", connection=redis_conn, default_timeout=600)

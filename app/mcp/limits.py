"""Per-user rate limits for the MCP endpoint and its link.

These don't use slowapi's @limiter.limit: it puts the request path, and so the token,
into its Redis keys and warnings. They are per user, not per IP, because every Claude
or ChatGPT user arrives from the same few vendor addresses.
"""
import math
import time
import uuid

from limits import RateLimitItem, parse

from app.rate_limit import limiter

REQUESTS = parse("60/minute")
SAVES = parse("10/minute")  # each save costs an embedding, and links a transcription
NEW_LINKS = parse("10/minute")


def seconds_to_wait(limit: RateLimitItem, scope: str, user_id: uuid.UUID) -> int:
    """Count one use. Returns 0 if it is allowed, otherwise how long until the next is."""
    if limiter.limiter.hit(limit, scope, str(user_id)):
        return 0
    reset_at = limiter.limiter.get_window_stats(limit, scope, str(user_id)).reset_time
    return max(1, math.ceil(reset_at - time.time()))

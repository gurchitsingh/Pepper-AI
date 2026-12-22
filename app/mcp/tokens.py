"""The secret link that connects an LLM app to one user's saves.

Each user has at most one link; making a new one replaces the old. Only a SHA-256 of
the token is stored. A plain hash is enough (no bcrypt) because the token is 256
random bits, not something a person chose.
"""
import hashlib
import secrets
import uuid
from datetime import timedelta

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.models import McpToken, utcnow

# last_used_at is only for display, so don't write to the database on every request.
LAST_USED_RESOLUTION = timedelta(minutes=1)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue_token(db: Session, user_id: uuid.UUID) -> str:
    """Create the user's token, replacing any existing one. The only time it is readable."""
    token = secrets.token_urlsafe(32)
    fresh = {"token_hash": _hash(token), "created_at": utcnow(), "last_used_at": None}
    db.execute(
        insert(McpToken)
        .values(user_id=user_id, **fresh)
        .on_conflict_do_update(index_elements=[McpToken.user_id], set_=fresh)
    )
    db.commit()
    return token


def get_token(db: Session, user_id: uuid.UUID) -> McpToken | None:
    return db.get(McpToken, user_id)


def revoke_token(db: Session, user_id: uuid.UUID) -> None:
    db.query(McpToken).filter(McpToken.user_id == user_id).delete()
    db.commit()


def authenticate(db: Session, token: str) -> uuid.UUID | None:
    """The user this token belongs to, or None if it is unknown or revoked."""
    record = db.query(McpToken).filter(McpToken.token_hash == _hash(token)).first()
    if record is None:
        return None
    user_id, now = record.user_id, utcnow()
    if record.last_used_at is None or now - record.last_used_at > LAST_USED_RESOLUTION:
        record.last_used_at = now
        db.commit()
    return user_id

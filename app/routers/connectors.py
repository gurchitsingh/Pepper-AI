import os
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.mcp import limits, tokens
from app.models.models import User

router = APIRouter(prefix="/connectors", tags=["connectors"])


class McpLinkOut(BaseModel):
    url: str


class ConnectorStatusOut(BaseModel):
    connected: bool  # a link exists; last_used stays null until an app has used it
    last_used: datetime | None


def _public_base_url(request: Request) -> str:
    # Behind Render's proxy the request looks like plain http, so prefer the address
    # Render provides. PUBLIC_API_URL overrides it, e.g. for a custom domain.
    base = os.getenv("PUBLIC_API_URL") or os.getenv("RENDER_EXTERNAL_URL") or str(request.base_url)
    return base.rstrip("/")


@router.post("/mcp-token", response_model=McpLinkOut)
def create_mcp_link(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Make the user's MCP link. It can't be shown again, and it replaces any earlier link."""
    wait = limits.seconds_to_wait(limits.NEW_LINKS, "mcp-link", current_user.id)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {wait}s before making another link.",
            headers={"Retry-After": str(wait)},
        )
    response.headers["Cache-Control"] = "no-store"
    return McpLinkOut(url=f"{_public_base_url(request)}/mcp/{tokens.issue_token(db, current_user.id)}")


@router.get("/status", response_model=ConnectorStatusOut)
def connector_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    token = tokens.get_token(db, current_user.id)
    return ConnectorStatusOut(connected=token is not None, last_used=token.last_used_at if token else None)


@router.delete("/mcp-token", status_code=status.HTTP_204_NO_CONTENT)
def revoke_mcp_link(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tokens.revoke_token(db, current_user.id)

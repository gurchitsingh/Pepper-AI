"""Serves the MCP tools over Streamable HTTP at /mcp/{token}.

The token in the path is the credential, so it must not reach any log: the access log is
filtered here, and the MCP SDK is handed a request with the token already removed.
"""
import logging
import re
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from mcp.server.transport_security import TransportSecuritySettings
from starlette.routing import Route
from starlette.types import Receive, Scope, Send

from app.database import SessionLocal
from app.mcp import limits, tokens
from app.mcp.server import server


class RedactMcpToken(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(
                re.sub(r"/mcp/\S+", "/mcp/[redacted]", arg) if isinstance(arg, str) else arg for arg in record.args
            )
        return True


def _authorize(token: str) -> tuple[uuid.UUID | None, int]:
    with SessionLocal() as db:
        user_id = tokens.authenticate(db, token)
    if user_id is None:
        return None, 0
    return user_id, limits.seconds_to_wait(limits.REQUESTS, "mcp", user_id)


class McpEndpoint:
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        # POST is the whole protocol here: without sessions there is nothing to GET or
        # DELETE. Checked first so that opening the link in a browser doesn't count as use.
        if scope["method"] != "POST":
            response = JSONResponse({"detail": "Method Not Allowed"}, 405, headers={"Allow": "POST"})
            return await response(scope, receive, send)

        user_id, wait = await run_in_threadpool(_authorize, scope["path_params"]["token"])
        if user_id is None:
            # 404 rather than 401, which would send MCP clients looking for an OAuth login.
            return await JSONResponse({"detail": "Not Found"}, 404)(scope, receive, send)
        if wait:
            response = JSONResponse({"detail": "Too many requests"}, 429, headers={"Retry-After": str(wait)})
            return await response(scope, receive, send)

        inner = {
            **scope,
            "path": "/mcp",
            "raw_path": b"/mcp",
            "path_params": {},
            "state": {**scope.get("state", {}), "mcp_user_id": user_id},
        }
        await scope["app"].state.mcp_sessions.handle_request(inner, receive, send)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Stateless with plain JSON replies: nothing is lost when Render restarts or sleeps.
    # A session manager can only run once, so each app start builds a new one. The SDK's
    # Host/Origin checks protect servers that trust the browser or network calling them;
    # this one trusts only the token.
    server.streamable_http_app(
        stateless_http=True,
        json_response=True,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )
    app.state.mcp_sessions = server.session_manager
    async with server.session_manager.run():
        yield


def install(app: FastAPI) -> None:
    logging.getLogger("uvicorn.access").addFilter(RedactMcpToken())
    app.router.routes.append(Route("/mcp/{token}", McpEndpoint(), include_in_schema=False))

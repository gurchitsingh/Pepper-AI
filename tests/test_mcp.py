"""End-to-end tests for the MCP server, driven by the official MCP Python SDK client.

The app runs as a real uvicorn process against a throwaway Postgres database (built
with `alembic upgrade head`) and a spare Redis DB, so these also cover the migration
and what actually reaches the server log. No AI provider is called: their keys are blank.

Needs `docker compose up -d db redis`. Run: python -m pytest tests/test_mcp.py
"""
import hashlib
import json
import os
import re
import socket
import subprocess
import sys
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import anyio
import httpx
import jwt
import psycopg2
import pytest
from mcp.client.client import Client
from redis import Redis

ROOT = Path(__file__).resolve().parent.parent
PG = os.getenv("MCP_TEST_PG", "postgresql://weave_user:weave_password@localhost:5432")
REDIS_URL = os.getenv("MCP_TEST_REDIS", "redis://localhost:6379/13")
JWT_SECRET = "test-secret-for-mcp-tests-only-0123456789"


class Server:
    def __init__(self, base, dsn, log_path):
        self.base = base
        self.dsn = dsn
        self.log_path = log_path
        self.tokens = []

    def sql(self, query, *params):
        connection = psycopg2.connect(self.dsn)
        try:
            with connection, connection.cursor() as cursor:
                cursor.execute(query, params)
                return cursor.fetchall() if cursor.description else None
        finally:
            connection.close()

    def new_user(self):
        user_id = str(uuid.uuid4())
        self.sql(
            "INSERT INTO users (id, email, username, created_at, updated_at) VALUES (%s, %s, %s, now(), now())",
            user_id, f"{user_id}@example.com", user_id,
        )
        return User(self, user_id)

    def log(self):
        return self.log_path.read_text(encoding="utf-8", errors="replace")


class User:
    def __init__(self, server, user_id):
        self.server = server
        self.id = user_id
        expires = datetime.now(timezone.utc) + timedelta(hours=1)
        self.headers = {
            "Authorization": "Bearer " + jwt.encode({"sub": user_id, "exp": expires}, JWT_SECRET, algorithm="HS256")
        }

    def api(self, method, path, **kwargs):
        return httpx.request(method, self.server.base + path, headers=self.headers, timeout=30, **kwargs)

    def connect(self):
        response = self.api("POST", "/connectors/mcp-token")
        assert response.status_code == 200, response.text
        url = response.json()["url"]
        self.server.tokens.append(url.rsplit("/", 1)[1])
        return url

    def add_item(self, text, title="Untitled", source_type="article", status="ready", duration=None):
        item_id = str(uuid.uuid4())
        self.server.sql(
            "INSERT INTO saved_items (id, user_id, source_type, title, status, duration_seconds, created_at) "
            "VALUES (%s, %s, %s, %s, %s, %s, now())",
            item_id, self.id, source_type, title, status, duration,
        )
        self.server.sql(
            "INSERT INTO transcripts (id, saved_item_id, raw_text, created_at) VALUES (%s, %s, %s, now())",
            str(uuid.uuid4()), item_id, text,
        )
        return item_id


@pytest.fixture(scope="module")
def server(tmp_path_factory):
    db_name = f"pepper_mcp_test_{uuid.uuid4().hex[:8]}"
    admin = psycopg2.connect(f"{PG}/postgres")
    admin.autocommit = True
    admin.cursor().execute(f"CREATE DATABASE {db_name}")
    redis = Redis.from_url(REDIS_URL)
    dsn = f"{PG}/{db_name}"
    env = {
        **os.environ,
        "DATABASE_URL": dsn,
        "REDIS_URL": REDIS_URL,
        "JWT_SECRET_KEY": JWT_SECRET,
        "JWT_ALGORITHM": "HS256",
        "PUBLIC_API_URL": "",
        "UPLOAD_DIR": str(tmp_path_factory.mktemp("uploads")),
        # Blank, not unset: load_dotenv() would fill an unset one from .env.
        **dict.fromkeys(("VOYAGE_API_KEY", "GROQ_API_KEY", "GOOGLE_API_KEY", "TAVILY_API_KEY"), ""),
    }
    log_path = tmp_path_factory.mktemp("log") / "server.log"
    process = None
    try:
        subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=ROOT, env=env, check=True)
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        env["RENDER_EXTERNAL_URL"] = f"http://127.0.0.1:{port}/"
        with open(log_path, "wb") as log:
            process = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(port)],
                cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT,
            )
        running = Server(f"http://127.0.0.1:{port}", dsn, log_path)
        for _ in range(240):
            try:
                httpx.get(running.base + "/health", timeout=5).raise_for_status()
                break
            except httpx.HTTPError:
                assert process.poll() is None, running.log()
                time.sleep(0.25)
        else:
            pytest.fail("server did not start:\n" + running.log())
        yield running
    finally:
        if process is not None:
            process.terminate()
            process.wait(timeout=20)
        # Only what this app writes, in case something else shares this Redis DB.
        for pattern in ("rq:*", "ratelimit*", "LIMITS:*"):
            for key in redis.scan_iter(pattern):
                redis.delete(key)
        admin.cursor().execute(f"DROP DATABASE {db_name} WITH (FORCE)")
        admin.close()


@pytest.fixture
def user(server):
    return server.new_user()


def call(url, tool, mode="auto", **arguments):
    async def run():
        async with Client(url, mode=mode) as client:
            return await client.call_tool(tool, arguments)

    return anyio.run(run)


def ok(result):
    assert not result.is_error, result.content
    return result.structured_content


def error_text(result):
    assert result.is_error
    return result.content[0].text


# --- connecting -------------------------------------------------------------


@pytest.mark.parametrize("mode", ["legacy", "auto"])
def test_sdk_client_sees_the_three_tools(user, mode):
    url = user.connect()

    async def run():
        async with Client(url, mode=mode) as client:
            return await client.list_tools()

    tools = {tool.name: tool for tool in anyio.run(run).tools}
    assert set(tools) == {"search_saves", "open_item", "save_note_or_link"}
    assert tools["search_saves"].annotations.read_only_hint is True
    assert tools["save_note_or_link"].annotations.read_only_hint is False


def test_status_follows_the_connection(user):
    status = lambda: user.api("GET", "/connectors/status").json()  # noqa: E731
    assert status() == {"connected": False, "last_used": None}

    url = user.connect()
    assert status() == {"connected": True, "last_used": None}

    ok(call(url, "search_saves", query="anything"))
    assert status()["connected"] is True
    assert datetime.fromisoformat(status()["last_used"]) > datetime.now(timezone.utc) - timedelta(minutes=1)

    assert user.api("DELETE", "/connectors/mcp-token").status_code == 204
    assert status() == {"connected": False, "last_used": None}
    assert httpx.post(url, json={}).status_code == 404


def test_new_link_replaces_the_old_one(user):
    old = user.connect()
    new = user.connect()
    assert old != new
    assert httpx.post(old, json={}).status_code == 404
    ok(call(new, "search_saves", query="anything"))


def test_link_uses_the_public_address_not_the_request_host(server, user):
    response = httpx.post(server.base + "/connectors/mcp-token", headers={**user.headers, "Host": "internal:10000"})
    assert response.json()["url"].startswith(server.base + "/mcp/")
    server.tokens.append(response.json()["url"].rsplit("/", 1)[1])


@pytest.mark.parametrize(
    "method,path",
    [("POST", "/connectors/mcp-token"), ("GET", "/connectors/status"), ("DELETE", "/connectors/mcp-token")],
)
def test_connector_endpoints_need_a_login(server, method, path):
    assert httpx.request(method, server.base + path).status_code == 401


def test_unknown_token_is_rejected(server):
    assert httpx.post(f"{server.base}/mcp/not-a-real-token", json={}).status_code == 404


def test_only_a_hash_of_the_token_is_stored(server, user):
    token = user.connect().rsplit("/", 1)[1]
    [(row,)] = server.sql("SELECT row_to_json(t)::text FROM mcp_tokens t WHERE user_id = %s", user.id)
    assert token not in row
    assert json.loads(row)["token_hash"] == hashlib.sha256(token.encode()).hexdigest()


# --- tools ------------------------------------------------------------------


@pytest.mark.parametrize("mode", ["legacy", "auto"])
def test_search_and_open_only_reach_own_saves(server, user, mode):
    stranger = server.new_user()
    mine = user.add_item("Sourdough needs a long cold proof.", title="Bread")
    theirs = stranger.add_item("Sourdough secrets of a stranger.", title="Private bread")
    url = user.connect()

    found = ok(call(url, "search_saves", mode=mode, query="sourdough"))["results"]
    assert [r["id"] for r in found] == [mine]
    assert "cold proof" in found[0]["snippet"]

    assert ok(call(url, "open_item", mode=mode, item_id=mine))["text"] == "Sourdough needs a long cold proof."
    assert "not found" in error_text(call(url, "open_item", mode=mode, item_id=theirs)).lower()


def test_search_snippet_shows_the_match_and_respects_limit(user):
    for n in range(4):
        user.add_item("filler " * 500 + f"the zebra number {n} " + "filler " * 500)
    found = ok(call(user.connect(), "search_saves", query="zebra", limit=3))["results"]
    assert len(found) == 3
    assert all("zebra" in r["snippet"] and len(r["snippet"]) < 500 for r in found)


def test_open_item_pages_through_long_text(user):
    text = "".join(f"{n:06d} " for n in range(7000))
    item = user.add_item(text)
    url = user.connect()

    pages, offset = [], 0
    while offset is not None:
        page = ok(call(url, "open_item", item_id=item, offset=offset))
        pages.append(page["text"])
        offset = page["next_offset"]
    assert len(pages) > 1
    assert "".join(pages) == text


def test_open_item_rejects_a_malformed_id(user):
    assert call(user.connect(), "open_item", item_id="nope").is_error


def test_saved_note_can_be_found_and_opened(user):
    url = user.connect()
    saved = ok(call(url, "save_note_or_link", content="Book the ferry to Havelock", title="Trip"))
    assert (saved["source_type"], saved["status"], saved["title"]) == ("note", "ready", "Trip")
    assert [r["id"] for r in ok(call(url, "search_saves", query="ferry"))["results"]] == [saved["id"]]
    assert ok(call(url, "open_item", item_id=saved["id"]))["text"] == "Book the ferry to Havelock"


@pytest.mark.parametrize(
    "link,source_type",
    [
        ("https://youtu.be/abc", "youtube"),
        ("https://www.instagram.com/reel/abc/", "instagram"),
        ("https://vm.tiktok.com/abc", "tiktok"),
        ("https://fb.watch/abc", "facebook"),
        ("https://example.com/why-youtube.com-won", "article"),
    ],
)
def test_saved_link_is_queued_with_the_right_type(user, link, source_type):
    saved = ok(call(user.connect(), "save_note_or_link", content=f" {link} "))
    assert (saved["source_type"], saved["source_url"], saved["status"]) == (source_type, link, "pending")
    redis = Redis.from_url(REDIS_URL)
    jobs = [redis.hget(b"rq:job:" + job_id, "description") for job_id in redis.lrange("rq:queue:ingestion", 0, -1)]
    assert [job for job in jobs if saved["id"].encode() in job]


def test_text_containing_a_link_is_a_note(user):
    saved = ok(call(user.connect(), "save_note_or_link", content="read https://example.com later"))
    assert saved["source_type"] == "note"


def test_empty_save_is_refused(user):
    assert call(user.connect(), "save_note_or_link", content="   ").is_error


def test_free_plan_limit_reaches_the_client(user):
    user.add_item("long video", duration=21 * 60)
    message = error_text(call(user.connect(), "save_note_or_link", content="one more"))
    assert "Free plan limit" in message


# --- limits and privacy -----------------------------------------------------


def test_requests_are_rate_limited_per_user(server, user):
    url, other = user.connect(), server.new_user().connect()
    with httpx.Client() as client:
        responses = [client.post(url, json={}) for _ in range(130)]
    limited = [r for r in responses if r.status_code == 429]
    assert limited and responses[0].status_code != 429
    assert int(limited[0].headers["retry-after"]) > 0
    # Swapping the link must not reset the allowance.
    assert httpx.post(user.connect(), json={}).status_code == 429
    ok(call(other, "search_saves", query="anything"))


def test_saves_have_a_tighter_limit(user):
    url = user.connect()

    async def run():
        async with Client(url) as client:
            return [await client.call_tool("save_note_or_link", {"content": f"note {n}"}) for n in range(25)]

    results = anyio.run(run)
    assert not results[0].is_error
    assert "too many" in error_text(results[-1]).lower()


def test_zz_no_token_ever_reaches_the_log(server):
    """Last on purpose: checks the log written by every test above."""
    log = server.log()
    assert re.search(r"POST /mcp/\[redacted\]", log), "expected redacted access-log lines"
    assert server.tokens
    assert [t for t in server.tokens if t in log] == []
    assert "not-a-real-token" not in log

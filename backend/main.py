"""FastAPI app: conversations CRUD, SSE agent chat, and workspace file API."""

from __future__ import annotations

import json
import mimetypes
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import conntest
import db
import llm
import providers
import settings
import tools
import workspace as ws

_MENTION_RE = re.compile(r"(?:^|[\s(\"'`])@?([A-Za-z0-9가-힣_.\-/]+\.[A-Za-z0-9]{1,12})")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    db.init_db()
    ws.root()
    yield


app = FastAPI(title="Chat Artifacts", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class NewConversation(BaseModel):
    model: str = llm.DEFAULT_MODEL
    effort: str = llm.DEFAULT_EFFORT


class PatchConversation(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    model: str | None = None
    effort: str | None = None


class ChatRequest(BaseModel):
    content: str = Field(min_length=1, max_length=100_000)
    model: str | None = None
    effort: str | None = None
    attachments: list[str] = Field(default_factory=list, max_length=20)


def _validate(model: str | None, effort: str | None) -> None:
    if model is not None and llm.get_spec(model) is None:
        raise HTTPException(400, f"unknown model: {model}")
    if effort is not None and effort not in llm.EFFORTS:
        raise HTTPException(400, f"unknown effort: {effort}")


def _require(conv_id: str) -> dict[str, Any]:
    conv = db.get_conversation(conv_id)
    if conv is None:
        raise HTTPException(404, "conversation not found")
    return conv


def _resolve_mentions(
    content: str, attachments: list[str]
) -> tuple[list[str], list[str], list[str]]:
    """Return (explicit_attachments, all_referenced_files, image_files)."""
    explicit: list[str] = []
    seen: set[str] = set()
    for raw in attachments:
        try:
            target = ws.resolve(raw, allow_root=False)
        except ws.WorkspaceError as exc:
            raise HTTPException(400, str(exc)) from exc
        if not target.is_file():
            raise HTTPException(400, f"attachment not found: {raw}")
        rel = ws.rel(target)
        if rel not in seen:
            seen.add(rel)
            explicit.append(rel)

    referenced = list(explicit)
    for m in _MENTION_RE.finditer(content):
        cand = m.group(1)
        try:
            target = ws.resolve(cand, allow_root=False)
        except ws.WorkspaceError:
            continue
        if target.exists():
            rel = ws.rel(target)
            if rel not in seen:
                seen.add(rel)
                referenced.append(rel)

    images = [p for p in referenced if ws.ext_of(p) in ws.IMAGE_EXT]
    return explicit, referenced, images


@app.get("/api/models")
async def get_models() -> dict[str, Any]:
    models: list[dict[str, Any]] = [
        {
            "id": m.id,
            "label": m.label,
            "available": llm.model_available(m),
            "provider": m.provider,
        }
        for m in llm.MODELS.values()
    ]
    models += [
        {
            "id": f"{llm.CUSTOM_PREFIX}{p.id}:{name}",
            "label": name,
            "available": True,
            "provider": "custom",
            "group": p.name,
        }
        for p in providers.list_all()
        for name in p.models
    ]
    local_names, local_error = await llm.list_local_models()
    models += [
        {
            "id": f"{llm.LOCAL_PREFIX}{n}",
            "label": n,
            "available": True,
            "provider": "local",
        }
        for n in local_names
    ]
    return {
        "models": models,
        "efforts": llm.EFFORTS,
        "default_model": llm.DEFAULT_MODEL,
        "default_effort": llm.DEFAULT_EFFORT,
        "local": {
            "base_url": settings.local_base_url(),
            "count": len(local_names),
            "error": local_error,
        },
    }


class ProviderIn(BaseModel):
    id: str | None = None  # None = new
    name: str
    base_url: str
    models: list[str] = Field(max_length=200)
    api_key: str | None = None  # None/"" = keep the saved key
    clear_key: bool = False


class SettingsUpdate(BaseModel):
    """Only the names present in ``values`` are changed; ``""``/null clears a value.

    ``providers`` (when present) replaces the whole list of user-added APIs.
    """

    values: dict[str, str | bool | None] = Field(default_factory=dict)
    providers: list[ProviderIn] | None = None


def _settings_snapshot() -> dict[str, Any]:
    return {**settings.snapshot(), "providers": providers.snapshot()}


@app.get("/api/settings")
def get_settings() -> dict[str, Any]:
    return _settings_snapshot()


@app.put("/api/settings")
def put_settings(body: SettingsUpdate) -> dict[str, Any]:
    try:
        values = dict(body.values)
        rows = None
        if body.providers is not None:
            rows, keys = providers.prepare([p.model_dump() for p in body.providers])
            values.update(keys)
        settings.update(values)  # validates everything before writing
        if rows is not None:
            providers.save(rows)
    except settings.SettingsError as exc:
        raise HTTPException(400, str(exc)) from exc
    except OSError as exc:
        raise HTTPException(500, f".env 저장 실패: {exc}") from exc
    return _settings_snapshot()


@app.post("/api/settings/test")
async def test_connection(body: conntest.TestRequest) -> dict[str, Any]:
    return await conntest.run(body)


@app.post("/api/settings/scan-local")
async def scan_local() -> dict[str, Any]:
    return {"servers": await conntest.scan_local()}


@app.get("/api/conversations")
def list_conversations() -> list[dict[str, Any]]:
    return db.list_conversations()


@app.post("/api/conversations", status_code=201)
def create_conversation(body: NewConversation) -> dict[str, Any]:
    _validate(body.model, body.effort)
    return db.create_conversation(body.model, body.effort)


@app.get("/api/conversations/{conv_id}")
def get_conversation(conv_id: str) -> dict[str, Any]:
    conv = _require(conv_id)
    return {**conv, "messages": db.get_messages(conv_id)}


@app.patch("/api/conversations/{conv_id}")
def patch_conversation(conv_id: str, body: PatchConversation) -> dict[str, Any]:
    _require(conv_id)
    _validate(body.model, body.effort)
    fields = {k: v for k, v in body.model_dump().items() if v is not None}
    updated = db.update_conversation(conv_id, **fields)
    if updated is None:
        raise HTTPException(404, "conversation not found")
    return updated


@app.delete("/api/conversations/{conv_id}", status_code=204)
def delete_conversation(conv_id: str) -> None:
    if not db.delete_conversation(conv_id):
        raise HTTPException(404, "conversation not found")


def _sse(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.post("/api/conversations/{conv_id}/chat")
async def chat(conv_id: str, body: ChatRequest) -> StreamingResponse:
    conv = _require(conv_id)
    _validate(body.model, body.effort)
    model_id = body.model or conv["model"]
    effort = body.effort or conv["effort"]
    spec = llm.get_spec(model_id)
    if spec is None:
        raise HTTPException(400, f"unknown model: {model_id}")
    if not llm.model_available(spec):
        raise HTTPException(400, f"{spec.key_env} is not configured (설정 메뉴에서 입력하세요)")

    explicit_att, referenced, images = _resolve_mentions(body.content, body.attachments)

    is_first = not db.get_messages(conv_id)
    user_events = [{"type": "attachment", "path": p} for p in explicit_att]
    db.add_message(conv_id, "user", body.content, events=user_events)
    updates: dict[str, str] = {"model": model_id, "effort": effort}
    if is_first:
        title = " ".join(body.content.split())[:30]
        updates["title"] = title or "새 대화"
    db.update_conversation(conv_id, **updates)
    history = [{"role": m["role"], "content": m["content"]} for m in db.get_messages(conv_id)]

    async def event_stream() -> AsyncIterator[str]:
        parts: list[str] = []
        events: list[dict[str, Any]] = []
        tool_idx: dict[str, int] = {}
        try:
            async for ev in llm.run_agent(spec, effort, history, referenced, images):
                etype = ev["type"]
                if etype == "delta":
                    parts.append(ev["text"])
                    yield _sse({"delta": ev["text"]})
                elif etype == "tool":
                    entry = {k: v for k, v in ev.items() if k != "type"}
                    tid = str(ev["id"])
                    if tid in tool_idx:
                        events[tool_idx[tid]] = {"type": "tool", **entry}
                    else:
                        tool_idx[tid] = len(events)
                        events.append({"type": "tool", **entry})
                    yield _sse({"tool": entry})
                elif etype == "file":
                    entry = {"path": ev["path"], "action": ev["action"]}
                    events.append({"type": "file", **entry})
                    yield _sse({"file": entry})
                elif etype == "notice":
                    events.append({"type": "notice", "text": ev["text"]})
                    yield _sse({"notice": ev["text"]})
                elif etype == "metrics":
                    entry = {k: v for k, v in ev.items() if k != "type"}
                    events.append({"type": "metrics", **entry})
                    yield _sse({"metrics": entry})
            yield _sse({"done": True})
        except Exception as exc:  # noqa: BLE001 - surface provider errors to the UI
            yield _sse({"error": f"{type(exc).__name__}: {exc}"})
        finally:
            for item in events:
                if item.get("type") == "tool" and item.get("status") == "running":
                    item["status"] = "stopped"
            if parts or events:
                db.add_message(conv_id, "assistant", "".join(parts), events=events)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ---- workspace files API ----------------------------------------------------


def _resolve_or_400(path: str, *, allow_root: bool = True) -> Path:
    try:
        return ws.resolve(path, allow_root=allow_root)
    except ws.WorkspaceError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/api/files")
def list_files_api(path: str = Query(default=".")) -> dict[str, Any]:
    target = _resolve_or_400(path)
    if not target.is_dir():
        raise HTTPException(404, "directory not found")
    return {"path": ws.rel(target), "entries": ws.list_dir(target)}


@app.get("/api/files/tree")
def files_tree_api() -> dict[str, Any]:
    return {"files": ws.walk_files()}


@app.get("/api/files/content")
def file_content_api(path: str = Query(...)) -> dict[str, Any]:
    target = _resolve_or_400(path, allow_root=False)
    if not target.is_file():
        raise HTTPException(404, "file not found")
    kind = ws.kind_of(target.name)
    if kind in ("image", "pdf"):
        return {
            "path": ws.rel(target),
            "name": target.name,
            "kind": kind,
            "size": target.stat().st_size,
            "content": None,
        }
    try:
        res = tools.read_file(ws.rel(target), start=0, max_chars=400_000)
    except ws.WorkspaceError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {
        "path": res["path"],
        "name": target.name,
        "kind": kind,
        "size": target.stat().st_size,
        "content": res["content"],
        "truncated": res["truncated"],
    }


@app.get("/api/files/raw")
def file_raw_api(path: str = Query(...), download: bool = Query(default=False)) -> FileResponse:
    target = _resolve_or_400(path, allow_root=False)
    if not target.is_file():
        raise HTTPException(404, "file not found")
    media = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    disp = "attachment" if download else "inline"
    headers = {
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
        "Content-Disposition": f'{disp}; filename="{ws.safe_name(target.name)}"',
    }
    return FileResponse(target, media_type=media, headers=headers)


@app.post("/api/files/upload")
async def upload_files_api(
    files: Annotated[list[UploadFile], File()],
    dir: Annotated[str, Form()] = ".",
) -> dict[str, Any]:
    dest_dir = _resolve_or_400(dir)
    if not dest_dir.is_dir():
        raise HTTPException(400, "target directory does not exist")
    uploaded: list[dict[str, Any]] = []
    for up in files:
        name = ws.safe_name(up.filename or "file")
        if ws.ext_of(name) not in ws.UPLOAD_EXT:
            raise HTTPException(400, f"unsupported file type: {name}")
        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = await up.read(1024 * 256)
            if not chunk:
                break
            total += len(chunk)
            if total > ws.MAX_UPLOAD_BYTES:
                raise HTTPException(413, f"file too large (max 25MB): {name}")
            chunks.append(chunk)
        dest = ws.unique_path(dest_dir, name)
        dest.write_bytes(b"".join(chunks))
        uploaded.append(
            {
                "path": ws.rel(dest),
                "name": dest.name,
                "size": total,
                "kind": ws.kind_of(dest.name),
            }
        )
    return {"uploaded": uploaded}


# Serve the built frontend when available (production mode).
_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> FileResponse:
        target = (_DIST / path).resolve()
        if path and target.is_file() and _DIST in target.parents:
            return FileResponse(target)
        return FileResponse(_DIST / "index.html")

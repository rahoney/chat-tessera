"""Connection tests for the settings dialog: use typed (unsaved) values, else the saved ones."""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable
from typing import Any, Literal

import httpx
import openai
from pydantic import BaseModel, Field

import capabilities
import llm
import providers
import search
import settings

LOCAL_CANDIDATES = (
    ("Ollama", "http://localhost:11434/v1"),
    ("LM Studio", "http://localhost:1234/v1"),
    ("llama.cpp", "http://localhost:8080/v1"),
    ("vLLM", "http://localhost:8000/v1"),
)


class TestRequest(BaseModel):
    target: Literal["openai", "exaone", "naver", "brave", "local", "custom"]
    values: dict[str, str] = Field(default_factory=dict)  # typed secrets by env name
    base_url: str | None = None  # local/custom; "" = default local address
    api_key: str | None = None  # custom only; None/"" = saved key of provider_id
    provider_id: str | None = None
    model: str | None = None
    list_only: bool = False  # read the model list without generating anything


def explain(exc: Exception) -> str:
    """Short Korean reason for a failed call."""
    if isinstance(exc, settings.SettingsError):
        return str(exc)
    if isinstance(exc, openai.APITimeoutError | httpx.TimeoutException | TimeoutError):
        return "응답 시간 초과"
    if isinstance(exc, openai.APIConnectionError | httpx.ConnectError):
        return "서버에 연결할 수 없습니다"
    if isinstance(exc, openai.APIStatusError | httpx.HTTPStatusError):
        code = exc.response.status_code
        known = {
            401: "API 키가 올바르지 않습니다",
            403: "이 키에 사용 권한이 없습니다",
            404: "주소 또는 모델을 찾을 수 없습니다",
            429: "사용 한도 초과 또는 잔액 부족",
        }
        return f"{known.get(code) or str(exc)[:200]} (HTTP {code})"
    return str(exc)[:200] or type(exc).__name__


async def _describe(base: str, names: list[str], key: str) -> list[dict[str, Any]]:
    caps = await asyncio.gather(*(capabilities.detect(base, n, key) for n in names))
    return [
        {"name": n, "tools": c.tools, "reasoning": c.reasoning, "vision": c.vision}
        for n, c in zip(names, caps, strict=True)
    ]


async def _builtin(model_id: str, env: str, req: TestRequest) -> dict[str, Any]:
    spec = llm.MODELS[model_id]
    await llm.ping(spec, req.values.get(env) or None)
    return {"message": f"{spec.label} 응답 확인"}


async def _local(req: TestRequest) -> dict[str, Any]:
    if req.base_url is None:
        base = settings.local_base_url()
    else:
        base = settings.normalize_base_url(req.base_url or settings.DEFAULT_LOCAL_BASE_URL)
    key = req.values.get("LOCAL_API_KEY") or ""
    if not key and settings.same_address(settings.local_base_url(), base):
        key = settings.get("LOCAL_API_KEY")  # never send the saved key to a different address
    if req.model:
        await llm.ping(llm.local_spec(req.model, base), key, timeout=120)
        return {"message": f"{req.model} 응답 확인"}
    if not req.list_only:
        capabilities.reset()  # models may have been updated on the server
    names, error = await llm.list_local_models(base, key)
    if error:
        raise settings.SettingsError(error)
    models = await _describe(base, names, key)
    if not names:
        raise settings.SettingsError("연결됐지만 설치된 모델이 없습니다")
    if req.list_only:
        return {"message": f"모델 {len(names)}개", "models": models}
    await llm.ping(llm.local_spec(names[0], base), key, timeout=120)
    return {"message": f"모델 {len(names)}개 · {names[0]} 응답 확인", "models": models}


async def _custom(req: TestRequest) -> dict[str, Any]:
    base = settings.normalize_base_url(req.base_url or "", label="추가 API")
    key = req.api_key or ""
    saved = providers.get(req.provider_id) if req.provider_id else None
    if not key and saved:
        key = settings.get(saved.key_env)
        if key and saved.base_url != base:  # never send a saved key to a different address
            raise settings.SettingsError("주소를 바꿨습니다. API 키를 다시 입력하세요")
    if req.list_only:
        names, error = await llm.fetch_models(base, key, timeout=10)
        if error:
            raise settings.SettingsError(error)
        models = [{"name": n, "tools": None, "reasoning": None, "vision": None} for n in names]
        return {"message": f"모델 {len(names)}개", "models": models}
    if not req.model:
        raise settings.SettingsError("테스트할 모델을 먼저 추가하세요")
    spec = llm.custom_spec(
        providers.Provider(req.provider_id or "00000000", "test", base, (req.model,)), req.model
    )
    await llm.ping(spec, key, timeout=60)
    return {"message": f"{req.model} 응답 확인"}


async def _naver(req: TestRequest) -> dict[str, Any]:
    cid = req.values.get("NAVER_CLIENT_ID") or settings.get("NAVER_CLIENT_ID")
    secret = req.values.get("NAVER_CLIENT_SECRET") or settings.get("NAVER_CLIENT_SECRET")
    if not (cid and secret):
        raise settings.SettingsError("Client ID와 Secret을 모두 입력하세요")
    await asyncio.to_thread(search.naver, "테스트", True, credentials=(cid, secret))
    return {"message": "검색 응답 확인"}


async def _brave(req: TestRequest) -> dict[str, Any]:
    key = req.values.get("BRAVE_SEARCH_API_KEY") or settings.get("BRAVE_SEARCH_API_KEY")
    if not key:
        raise settings.SettingsError("API 키를 입력하세요")
    await asyncio.to_thread(search.brave, "test", False, key=key)
    return {"message": "검색 응답 확인"}


async def run(req: TestRequest) -> dict[str, Any]:
    """Never raises for a failed connection: ``{"ok": false, "message": reason}`` instead."""
    started = time.perf_counter()
    job: Awaitable[dict[str, Any]]
    if req.target == "openai":
        job = _builtin("gpt-6-luna", "OPENAI_API_KEY", req)
    elif req.target == "exaone":
        job = _builtin("k-exaone_v2.5", "EXAONE_API_KEY", req)
    elif req.target == "naver":
        job = _naver(req)
    elif req.target == "brave":
        job = _brave(req)
    elif req.target == "local":
        job = _local(req)
    else:
        job = _custom(req)
    try:
        result = {"ok": True, "models": [], **(await job)}
    except Exception as exc:  # noqa: BLE001 - any failure is the test's answer
        result = {"ok": False, "models": [], "message": explain(exc)}
    result["ms"] = round((time.perf_counter() - started) * 1000)
    return result


async def scan_local() -> list[dict[str, Any]]:
    """Look for a local LLM server on the usual ports."""
    found = await asyncio.gather(
        *(llm.fetch_models(base, timeout=2.0) for _, base in LOCAL_CANDIDATES)
    )
    return [
        {"name": name, "base_url": base, "count": len(models)}
        for (name, base), (models, error) in zip(LOCAL_CANDIDATES, found, strict=True)
        if error is None
    ]

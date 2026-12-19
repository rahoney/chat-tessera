"""Web search with a fallback chain: Naver (API HUB) / DuckDuckGo / Brave.

Order (user specified):
    domestic (kr):  Naver -> DuckDuckGo -> Brave
    global:         DuckDuckGo -> Brave -> Naver
A later source is only queried when the earlier ones errored, have no key, or returned
fewer than ``MIN_RESULTS`` unique results.
"""

from __future__ import annotations

import html
import os
import re
from collections.abc import Callable
from typing import Any

import httpx

MIN_RESULTS = 3
MAX_RESULTS = 8
TIMEOUT = 10

NAVER_HUB_BASE = "https://naverapihub.apigw.ntruss.com"
NAVER_CATEGORY_MAP = {
    "web": "webkr",
    "news": "news",
    "blog": "blog",
    "local": "local",
    "cafe": "cafearticle",
}

Result = dict[str, str]
Searcher = Callable[[str, bool], list[Result]]

ORDER: dict[str, list[str]] = {
    "kr": ["naver", "ddg", "brave"],
    "global": ["ddg", "brave", "naver"],
}
_HANGUL = re.compile(r"[\u3131-\u318e\uac00-\ud7a3]")
_TAGS = re.compile(r"<[^>]+>")


def detect_region(query: str, region: str | None) -> str:
    if region in ORDER:
        return region
    return "kr" if _HANGUL.search(query) else "global"


def _clean(text: str) -> str:
    return html.unescape(_TAGS.sub("", text or "")).strip()


def _naver_credentials() -> tuple[str, str]:
    key_id = os.environ.get("NAVER_CLIENT_ID") or os.environ.get("NCP_API_KEY_ID") or ""
    secret = os.environ.get("NAVER_CLIENT_SECRET") or os.environ.get("NCP_API_KEY") or ""
    return key_id, secret


def has_key(source: str) -> bool:
    if source == "naver":
        return all(_naver_credentials())
    if source == "brave":
        return bool(os.environ.get("BRAVE_SEARCH_API_KEY"))
    return True  # ddg needs no key


def _parse_naver_error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
    except ValueError:
        return f"HTTP {resp.status_code}: {resp.text[:120]}"
    if isinstance(data, dict):
        if isinstance(data.get("error"), dict):
            err = data["error"]
            return f"HTTP {resp.status_code} ({err.get('errorCode')}): {err.get('message')}"
        if "errorCode" in data:
            return f"HTTP {resp.status_code} ({data.get('errorCode')}): {data.get('errorMessage')}"
    return f"HTTP {resp.status_code}: {str(data)[:160]}"


def naver(
    query: str, kr: bool, *, category: str = "web", credentials: tuple[str, str] | None = None
) -> list[Result]:
    del kr
    search_type = NAVER_CATEGORY_MAP.get(category, "webkr")
    key_id, secret = credentials or _naver_credentials()
    params: dict[str, str | int] = {
        "query": query,
        "display": 5 if search_type == "local" else MAX_RESULTS,
        "start": 1,
        "format": "json",
    }
    if search_type == "news":
        params["sort"] = "sim"
    resp = httpx.get(
        f"{NAVER_HUB_BASE}/search/v1/{search_type}",
        params=params,
        headers={
            "X-NCP-APIGW-API-KEY-ID": key_id,
            "X-NCP-APIGW-API-KEY": secret,
        },
        timeout=TIMEOUT,
    )
    if not resp.is_success:
        raise RuntimeError(_parse_naver_error(resp))

    items = resp.json().get("items", [])
    out: list[Result] = []
    for i in items:
        title = _clean(i.get("title", ""))
        url = i.get("originallink") or i.get("link") or ""
        desc = _clean(i.get("description", ""))
        if search_type == "local":
            addr = i.get("roadAddress") or i.get("address") or ""
            cat = i.get("category") or ""
            extra = " · ".join(p for p in (cat, addr) if p)
            desc = f"{extra} — {desc}".strip(" —") if extra else desc
        elif search_type == "news" and i.get("pubDate"):
            desc = f"[{i['pubDate']}] {desc}".strip()
        out.append({"title": title, "url": url, "snippet": desc})
    return out


def ddg(query: str, kr: bool) -> list[Result]:
    from ddgs import DDGS

    rows: list[dict[str, Any]] = DDGS().text(
        query, region="kr-kr" if kr else "wt-wt", max_results=MAX_RESULTS
    )
    return [
        {"title": r.get("title", ""), "url": r.get("href", ""), "snippet": r.get("body", "")}
        for r in rows
    ]


def brave(query: str, kr: bool, *, key: str | None = None) -> list[Result]:
    params: dict[str, str | int] = {"q": query, "count": MAX_RESULTS}
    if kr:
        params.update({"country": "KR", "search_lang": "ko"})
    resp = httpx.get(
        "https://api.search.brave.com/res/v1/web/search",
        params=params,
        headers={
            "Accept": "application/json",
            "X-Subscription-Token": key or os.environ["BRAVE_SEARCH_API_KEY"],
        },
        timeout=TIMEOUT,
    )
    resp.raise_for_status()
    items = resp.json().get("web", {}).get("results", [])
    return [
        {
            "title": _clean(i.get("title", "")),
            "url": i.get("url", ""),
            "snippet": _clean(i.get("description", "")),
        }
        for i in items
    ]


SEARCHERS: dict[str, Searcher] = {"naver": naver, "ddg": ddg, "brave": brave}


def search(
    query: str,
    region: str | None = None,
    category: str = "web",
    searchers: dict[str, Searcher] | None = None,
) -> dict[str, Any]:
    """Run the fallback chain and return merged, de-duplicated results."""
    fns: dict[str, Searcher]
    if searchers is not None:
        fns = searchers
    else:
        fns = {**SEARCHERS, "naver": lambda q, kr: naver(q, kr, category=category)}
    reg = detect_region(query, region)
    kr = reg == "kr"
    results: list[Result] = []
    seen: set[str] = set()
    used: list[str] = []
    errors: dict[str, str] = {}
    for source in ORDER[reg]:
        if searchers is None and not has_key(source):
            errors[source] = "API key not configured"
            continue
        try:
            found = fns[source](query, kr)
        except Exception as exc:  # noqa: BLE001 - any provider failure falls through
            errors[source] = f"{type(exc).__name__}: {str(exc)[:160]}"
            continue
        used.append(source)
        for r in found:
            key = r.get("url") or r.get("title", "")
            if key and key not in seen:
                seen.add(key)
                results.append({**r, "source": source})
        if len(results) >= MIN_RESULTS:
            break
    return {
        "ok": bool(results),
        "region": reg,
        "sources_used": used,
        "errors": errors,
        "results": results[:MAX_RESULTS],
    }

"""Sandboxed access to the ``workspace/`` directory.

Every path coming from the model or the browser goes through :func:`resolve`, which
refuses absolute paths, ``..`` segments, hidden files and symlink escapes.
"""

from __future__ import annotations

import os
import re
import time
from pathlib import Path

ROOT: Path = Path(
    os.environ.get("WORKSPACE_DIR", Path(__file__).resolve().parent.parent / "workspace")
).resolve()

MAX_UPLOAD_BYTES = 25 * 1024 * 1024
MAX_WRITE_BYTES = 5 * 1024 * 1024
MAX_READ_BYTES = 5 * 1024 * 1024

TEXT_EXT = {
    "txt", "md", "markdown", "csv", "tsv", "json", "jsonl", "html", "htm", "xml", "yaml",
    "yml", "toml", "ini", "log", "py", "js", "ts", "tsx", "jsx", "css", "sql", "sh", "java",
    "c", "cpp", "h", "go", "rs", "rb", "php", "svg",
}  # fmt: skip
IMAGE_EXT = {"png", "jpg", "jpeg", "gif", "webp"}
PDF_EXT = {"pdf"}
UPLOAD_EXT = TEXT_EXT | IMAGE_EXT | PDF_EXT


class WorkspaceError(Exception):
    """Raised for any invalid or forbidden workspace operation."""


def root() -> Path:
    ROOT.mkdir(parents=True, exist_ok=True)
    return ROOT


def ext_of(name: str) -> str:
    return name.rsplit(".", 1)[-1].lower() if "." in name else ""


def kind_of(name: str) -> str:
    ext = ext_of(name)
    if ext == "csv" or ext == "tsv":
        return "csv"
    if ext in {"md", "markdown"}:
        return "md"
    if ext in {"json", "jsonl"}:
        return "json"
    if ext in {"html", "htm"}:
        return "html"
    if ext in IMAGE_EXT or ext == "svg":
        return "image"
    if ext in PDF_EXT:
        return "pdf"
    return "text"


def resolve(rel: str, *, allow_root: bool = True) -> Path:
    """Map a user supplied relative path to an absolute path inside the workspace."""
    if not isinstance(rel, str):
        raise WorkspaceError("path must be a string")
    text = rel.strip().replace("\\", "/")
    if "\x00" in text:
        raise WorkspaceError("invalid path")
    text = text.removeprefix("workspace/")
    if text.startswith("/") or re.match(r"^[A-Za-z]:", text):
        raise WorkspaceError("absolute paths are not allowed; use a path relative to workspace/")
    parts = [p for p in text.split("/") if p not in ("", ".")]
    if any(p == ".." for p in parts):
        raise WorkspaceError("'..' is not allowed in paths")
    if any(p.startswith(".") for p in parts):
        raise WorkspaceError("hidden files are not accessible")
    base = root()
    target = (base / Path(*parts)).resolve() if parts else base
    if target != base and base not in target.parents:
        raise WorkspaceError("path escapes the workspace")
    if target == base and not allow_root:
        raise WorkspaceError("a file path is required")
    return target


def rel(path: Path) -> str:
    """Workspace-relative POSIX path for display."""
    r = path.resolve().relative_to(root())
    return r.as_posix() or "."


def safe_name(filename: str) -> str:
    """Sanitize an uploaded filename (no directories, no control chars, not hidden)."""
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    name = re.sub(r"[\x00-\x1f<>:\"|?*]", "_", name).strip().lstrip(".")
    return name[:150] or "file"


def unique_path(directory: Path, name: str) -> Path:
    candidate = directory / name
    if not candidate.exists():
        return candidate
    stem, dot, ext = name.rpartition(".")
    if not dot:
        stem, ext = name, ""
    i = 1
    while True:
        candidate = directory / (f"{stem} ({i}).{ext}" if ext else f"{stem} ({i})")
        if not candidate.exists():
            return candidate
        i += 1


def backup(path: Path) -> Path | None:
    """Copy an existing file to ``<name>.<timestamp>.bak`` before it is changed."""
    if not path.is_file():
        return None
    stamp = time.strftime("%Y%m%d-%H%M%S")
    bak = path.with_name(f"{path.name}.{stamp}.bak")
    n = 1
    while bak.exists():
        bak = path.with_name(f"{path.name}.{stamp}-{n}.bak")
        n += 1
    bak.write_bytes(path.read_bytes())
    return bak


def is_hidden_entry(name: str) -> bool:
    return name.startswith(".") or name.endswith(".bak")


def list_dir(path: Path) -> list[dict[str, object]]:
    if not path.is_dir():
        raise WorkspaceError("not a directory")
    entries: list[dict[str, object]] = []
    for child in sorted(path.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
        if is_hidden_entry(child.name):
            continue
        try:
            st = child.stat()
        except OSError:
            continue
        entries.append(
            {
                "name": child.name,
                "path": rel(child),
                "is_dir": child.is_dir(),
                "size": 0 if child.is_dir() else st.st_size,
                "mtime": st.st_mtime,
            }
        )
    return entries


def walk_files(limit: int = 3000, max_depth: int = 6) -> list[str]:
    """All visible files (relative paths), for the @-picker."""
    base = root()
    out: list[str] = []
    for dirpath, dirnames, filenames in os.walk(base):
        depth = len(Path(dirpath).relative_to(base).parts)
        dirnames[:] = (
            [d for d in sorted(dirnames) if not is_hidden_entry(d)] if depth < max_depth else []
        )
        for f in sorted(filenames):
            if is_hidden_entry(f):
                continue
            full = Path(dirpath) / f
            if full.is_symlink() and base not in full.resolve().parents:
                continue
            out.append(rel(full))
            if len(out) >= limit:
                return out
    return out

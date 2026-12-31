"""Sandboxed access to the ``workspace/`` directory.

Every path coming from the model or the browser goes through :func:`resolve`, which
refuses absolute paths, ``..`` segments, hidden files and symlink escapes.

Files of one conversation live in ``chats/<conversation id>/`` and go when it is deleted;
everything else in the workspace is shared by all conversations. While a chat is answered
(:func:`enter_chat`) the model's paths start in its own folder, see :func:`locate`.
"""

from __future__ import annotations

import os
import re
import shutil
import time
from contextvars import ContextVar
from pathlib import Path

ROOT: Path = Path(
    os.environ.get("WORKSPACE_DIR", Path(__file__).resolve().parent.parent / "workspace")
).resolve()

CHATS = "chats"
CHAT_ID = r"[0-9a-f]{32}"
SHARED_PREFIX = "workspace/"
# In the folder of a chat that is not saved (yet): only such folders are ever cleaned up.
_UNSAVED = ".unsaved"
_TRASH = ".trash-"
UNSAVED_KEEP_SECONDS = 7 * 24 * 3600
_chat: ContextVar[str | None] = ContextVar("chat", default=None)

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
    text = text.removeprefix(SHARED_PREFIX)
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


# ---- folders of conversations ------------------------------------------------


def chat_dir(chat_id: str) -> Path:
    if not re.fullmatch(CHAT_ID, chat_id):
        raise WorkspaceError("invalid conversation id")
    return resolve(f"{CHATS}/{chat_id}")


def enter_chat(chat_id: str | None) -> None:
    """Make ``chat_id`` the chat whose folder the rest of this request works in."""
    _chat.set(chat_id)


def home() -> Path | None:
    chat_id = _chat.get()
    return chat_dir(chat_id) if chat_id else None


def _own(target: Path) -> Path:
    """The path in the folder of this chat that a workspace path stands for."""
    own, base = home(), root() / CHATS
    if own is None or target == base or base in target.parents:
        return target
    return resolve(f"{rel(own)}/{rel(target)}")


def locate(path: str) -> Path:
    """What ``path`` means in this chat: its own file, else a shared one of that name.

    ``workspace/x`` names the shared file first; ``chats/<id>/x`` is a file of that chat.
    """
    target = resolve(path)
    own = _own(target)
    first, second = (target, own) if path.strip().startswith(SHARED_PREFIX) else (own, target)
    if first.exists() or not second.exists():
        return first if first.exists() else own
    return second


def locate_for_write(path: str, *, existing: bool) -> Path:
    """Like :func:`locate`, but new files go to this chat and other chats are read-only."""
    target = locate(path) if existing else _own(resolve(path, allow_root=False))
    own, base = home(), root() / CHATS
    if own is not None and (target == own or target == base or target in base.parents):
        raise WorkspaceError("a file path is required")
    if own is not None and base in target.parents and own not in target.parents:
        raise WorkspaceError(
            "files of other chats are read-only; save a copy under a plain name in this chat"
        )
    return target


def shown(path: Path) -> str:
    """The path as the model sees and may use it (:func:`locate` understands it)."""
    own, full = home(), rel(path)
    if own is None:
        return full
    if path == own or own in path.parents:
        return path.relative_to(own).as_posix()
    return full if full.split("/")[0] == CHATS else SHARED_PREFIX + full


def mark_unsaved(chat_id: str, create: bool = False) -> None:
    folder = chat_dir(chat_id)
    if create:
        folder.mkdir(parents=True, exist_ok=True)
    if folder.is_dir():
        (folder / _UNSAVED).touch()


def mark_saved(chat_id: str) -> None:
    (chat_dir(chat_id) / _UNSAVED).unlink(missing_ok=True)


def copy_chat(from_id: str, to_id: str) -> None:
    if chat_dir(from_id).is_dir():
        shutil.copytree(chat_dir(from_id), chat_dir(to_id))


def trash_chat(chat_id: str) -> Path | None:
    """Take a chat's folder away in one step, so that a failure leaves it complete."""
    folder = chat_dir(chat_id)
    if not folder.is_dir():
        return None
    return folder.rename(folder.with_name(f"{_TRASH}{chat_id}-{time.time_ns()}"))


def empty_trash(trash: Path | None) -> None:
    if trash is not None:
        shutil.rmtree(trash, ignore_errors=True)  # what is left goes at the next start


def remove_chat(chat_id: str) -> None:
    empty_trash(trash_chat(chat_id))


def clean_up() -> None:
    """Remove what a crash left behind: deleted folders and old ones of unsaved chats."""
    base = root() / CHATS
    if not base.is_dir():
        return
    for folder in list(base.iterdir()):
        if folder.name.startswith(_TRASH):
            empty_trash(folder)
            continue
        marker = folder / _UNSAVED
        if (
            re.fullmatch(CHAT_ID, folder.name)
            and marker.is_file()
            and time.time() - marker.stat().st_mtime > UNSAVED_KEEP_SECONDS
        ):
            remove_chat(folder.name)


# ---- names and listings --------------------------------------------------------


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


def walk_files(limit: int = 3000, max_depth: int = 8, start: Path | None = None) -> list[str]:
    """All visible files (relative paths) in the workspace or in ``start``."""
    base = root()
    out: list[str] = []
    for dirpath, dirnames, filenames in os.walk(start or base):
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

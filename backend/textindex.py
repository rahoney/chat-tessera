"""What the message search index holds: pairs of letters, and how words sound.

Everything the index is asked is a lookup of its own terms, so no message text is read to answer.
After changing what these functions return, rename the table in db.py so it is built again.
"""

from __future__ import annotations

import itertools
import re
import unicodedata

# The same characters as SEPARATORS in frontend/src/lib/search.ts.
_SEPARATORS = re.compile(r"""[\s\-_.,:;·/~'"()\[\]]+""")

# From here to _words: the same sounds as frontend/src/lib/search.ts, which explains them.
_INITIAL = ("k", "k", "n", "t", "t", "r", "m", "p", "p", "s", "s", "", "c", "c", "c", "k", "t", "p", "h")  # fmt: skip
_FINAL = ("", "k", "k", "k", "n", "n", "n", "t", "r", "k", "m", "r", "r", "r", "p", "r", "m", "p", "p", "t", "t", "n", "t", "t", "k", "t", "p", "")  # fmt: skip
_SPELLING = [
    (re.compile(pattern), sound)
    for pattern, sound in (
        ("github", "KTHP"),
        ("tion", "S.N"),
        ("sch", "SK"),
        ("tch|ch", "C"),
        ("ph", "P"),
        ("sh|th", "S"),
        ("gh", ""),
        ("wh", "."),
        ("ng$", "N"),
        ("ck|q", "K"),
        ("x", "KS"),
        ("c(?=[eiy])", "S"),
        ("g(?=[eiy])", "C"),
        ("r+(?![aeiouyr])", ""),
        ("[cgk]", "K"),
        ("[dt]", "T"),
        ("[bfpv]", "P"),
        ("[jz]", "C"),
        ("[lr]", "R"),
        ("[aeiouwy]", "."),
    )
]
_WORD = re.compile(r"[가-힣]+|[a-z]+|[0-9]+")
_DOUBLED = re.compile(r"([a-z])\1+")

_MAX_SOUND = 12  # longer words are told apart well enough by their start


def squash(text: str) -> str:
    return _SEPARATORS.sub("", unicodedata.normalize("NFC", text).lower())


def _sound(word: str) -> str:
    if word >= "가":
        codes = [ord(ch) - 0xAC00 for ch in word]
        out = "".join(f"{_INITIAL[c // 588]}.{_FINAL[c % 28]}" for c in codes)
    else:
        out = word
        for pattern, sound in _SPELLING:
            out = pattern.sub(sound, out)
        out = out.lower()
    return _DOUBLED.sub(r"\1", out).replace(".", "")


def _words(text: str) -> list[tuple[bool, str]]:
    """(is it Hangul, its sound) for each word."""
    found = _WORD.findall(unicodedata.normalize("NFC", text).lower())
    return [(w >= "가", _sound(w)) for w in found]


def pairs(text: str) -> str:
    """Each two neighbouring letters as one term, so a phrase of terms is an exact substring."""
    s = squash(text)
    return " ".join(f"{ord(a):05x}{ord(b):05x}" for a, b in itertools.pairwise(s))


def sounds(text: str) -> str:
    """Terms for each word: h or l (Hangul, Latin) with its sounds, and hh or ll with the sounds
    from there on through the following words, for "mind map"."""
    words = _words(text)
    terms: set[str] = set()
    for i, (hangul, sound) in enumerate(words):
        if not sound or sound.isdigit():
            continue
        script = "h" if hangul else "l"
        terms.add(f"{script}_{sound[:_MAX_SOUND]}")
        run = ""
        for _, following in words[i : i + _MAX_SOUND]:
            run += following
            if len(run) >= _MAX_SOUND:
                break
        terms.add(f"{script}{script}_{run[:_MAX_SOUND]}")
    return " ".join(sorted(terms))


def exact_query(query: str) -> str | None:
    """FTS5 query for messages with these letters; None for less than two of them."""
    terms = pairs(query)
    return f'pairs : "{terms}"' if terms else None


def alike_query(query: str) -> str | None:
    """FTS5 query for messages with a word of the other script that sounds like this one."""
    words = _words(query)
    key = "".join(sound for _, sound in words)[:_MAX_SOUND]
    size = sum(not ch.isdigit() for ch in key)
    if size < 3:
        return None
    script = "l" if words[0][0] else "h"
    if size >= 5:
        return f'sounds : "{script}{script}_{key}"*'
    # So few sounds turn up by accident across words (검색 in "com who is c"), so look inside one.
    # Three also start too many English words; Korean ones need the prefix for endings (파이썬을).
    prefix = "" if size == 3 and script == "l" else "*"
    return f'sounds : "{script}_{key}"{prefix}'

"""Latency / throughput measurements for one agent run (pure, clock-injectable)."""

from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any


class RunMetrics:
    """Collects TTFT, generation speed and token usage across the steps of an agent run."""

    def __init__(self, clock: Callable[[], float] = time.perf_counter) -> None:
        self._clock = clock
        self._t0 = clock()
        self._first: float | None = None
        self._step_first: float | None = None
        self._gen_seconds = 0.0
        self._input: int | None = None
        self._output: int | None = None
        self._hidden: int = 0
        self.steps = 0

    def step_start(self) -> None:
        self.steps += 1
        self._step_first = None

    def token(self) -> None:
        """Call for every streamed model delta (text, reasoning or tool-call arguments)."""
        if self._step_first is None:
            self._step_first = self._clock()
            if self._first is None:
                self._first = self._step_first

    def step_end(self) -> None:
        if self._step_first is not None:
            self._gen_seconds += max(0.0, self._clock() - self._step_first)
        self._step_first = None

    def add_usage(
        self, input_tokens: int | None, output_tokens: int | None, hidden: int = 0
    ) -> None:
        """``hidden`` = reasoning tokens that were never streamed (excluded from tokens/s)."""
        if input_tokens is not None:
            self._input = (self._input or 0) + input_tokens
        if output_tokens is not None:
            self._output = (self._output or 0) + output_tokens
            self._hidden += hidden

    def summary(self) -> dict[str, Any]:
        total = self._clock() - self._t0
        tps: float | None = None
        if self._output is not None and self._gen_seconds > 0:
            visible = max(0, self._output - self._hidden)
            if visible:
                tps = round(visible / self._gen_seconds, 1)
        return {
            "ttft_ms": None if self._first is None else round((self._first - self._t0) * 1000),
            "total_ms": round(total * 1000),
            "input_tokens": self._input,
            "output_tokens": self._output,
            "tps": tps,
            "steps": self.steps,
        }

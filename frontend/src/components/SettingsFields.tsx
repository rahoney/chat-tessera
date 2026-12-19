import { Check, LoaderCircle } from "lucide-react";
import type { ModelCaps, SecretSetting } from "../types";
import { Button } from "./ui/button";

export type TestState = { state: "testing" } | { state: "ok" | "bad"; text: string };

export function TestStatus({ result }: { result: TestState | undefined }) {
  if (!result) return null;
  if (result.state === "testing") {
    return (
      <span className="state" role="status">
        <LoaderCircle className="animate-spin" /> 확인하는 중
      </span>
    );
  }
  return (
    <span className={`state ${result.state}`} role="status">
      {result.state === "ok" && <Check aria-hidden />}
      {result.state === "ok" ? "연결됨" : "실패"} · {result.text}
    </span>
  );
}

export function KeyInput({
  label,
  configured,
  masked,
  value,
  cleared,
  onChange,
  onClear,
}: {
  label: string;
  configured: boolean;
  masked: string;
  value: string;
  cleared: boolean;
  onChange: (v: string) => void;
  onClear: (clear: boolean) => void;
}) {
  return (
    <div className="set-input">
      <input
        className="field"
        type="password"
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={
          cleared
            ? "저장하면 삭제됩니다"
            : configured
              ? `저장됨 (${masked}) · 바꾸려면 새 키 입력`
              : "키 입력"
        }
        disabled={cleared}
        onChange={(e) => onChange(e.target.value)}
      />
      {configured && (
        <Button variant={cleared ? "ghost" : "bad"} size="sm" onClick={() => onClear(!cleared)}>
          {cleared ? "삭제 취소" : "키 삭제"}
        </Button>
      )}
    </div>
  );
}

export interface SecretState {
  inputs: Record<string, string>;
  cleared: Set<string>;
  setInput: (name: string, value: string) => void;
  setClear: (name: string, clear: boolean) => void;
}

/** `label` is the visible caption; leave it out when the card title already says it. */
export function SecretField({
  item,
  label,
  state,
}: {
  item: SecretSetting;
  label?: string;
  state: SecretState;
}) {
  return (
    <div className="set-row">
      {label && <span>{label}</span>}
      <KeyInput
        label={item.label}
        configured={item.configured}
        masked={item.masked}
        value={state.inputs[item.name] ?? ""}
        cleared={state.cleared.has(item.name)}
        onChange={(v) => state.setInput(item.name, v)}
        onClear={(c) => state.setClear(item.name, c)}
      />
    </div>
  );
}

const CAPS: { key: "tools" | "reasoning" | "vision"; label: string }[] = [
  { key: "tools", label: "도구" },
  { key: "reasoning", label: "생각 깊이" },
  { key: "vision", label: "이미지" },
];

export function CapBadges({ model }: { model: ModelCaps }) {
  if (CAPS.every((c) => model[c.key] === null)) {
    return <span className="muted">지원 기능은 첫 사용 때 자동 확인</span>;
  }
  return (
    <span className="flex gap-2 text-sm">
      {CAPS.map((c) => (
        <span
          key={c.key}
          className={model[c.key] ? "text-ok" : "text-soft"}
          title={`${c.label} ${model[c.key] ? "지원" : "미지원"}`}
        >
          {model[c.key] ? "✓" : "–"} {c.label}
        </span>
      ))}
    </span>
  );
}

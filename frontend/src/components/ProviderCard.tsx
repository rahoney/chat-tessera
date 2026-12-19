import { X } from "lucide-react";
import { useId, useState } from "react";
import { api } from "../api";
import { isComposing } from "../lib/utils";
import { KeyInput, TestStatus, type TestState } from "./SettingsFields";
import { Button, IconButton } from "./ui/button";

/** Editable copy of a user-added API; `id` is null until it is saved. */
export interface ProviderDraft {
  uid: string;
  id: string | null;
  name: string;
  base_url: string;
  models: string[];
  apiKey: string;
  clearKey: boolean;
  configured: boolean;
  masked: string;
}

export function ProviderCard({
  draft,
  result,
  onChange,
  onRemove,
  onTest,
}: {
  draft: ProviderDraft;
  result: TestState | undefined;
  onChange: (patch: Partial<ProviderDraft>) => void;
  onRemove: () => void;
  onTest: () => void;
}) {
  const listId = useId();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const [listState, setListState] = useState<string | null>(null);

  const addModel = (name: string) => {
    const value = name.trim();
    if (!value) return;
    if (!draft.models.includes(value)) onChange({ models: [...draft.models, value] });
    setTyped("");
  };

  const loadModels = async () => {
    setListState("불러오는 중…");
    try {
      const res = await api.testConnection({
        target: "custom",
        base_url: draft.base_url,
        api_key: draft.apiKey.trim(),
        provider_id: draft.id,
        list_only: true,
      });
      setFound(res.models.map((m) => m.name));
      setListState(
        res.ok
          ? `${res.models.length}개를 찾았습니다. 입력란에서 골라 추가하세요.`
          : `목록을 못 불러왔습니다: ${res.message}. 모델 이름을 직접 입력해도 됩니다.`,
      );
    } catch (e) {
      setListState((e as Error).message);
    }
  };

  return (
    <div className="svc">
      <div className="svc-head">
        <strong>{draft.name || "새 API"}</strong>
        <TestStatus result={result} />
        <span className="flex-1" />
        <Button size="sm" onClick={onTest}>
          확인
        </Button>
        <Button variant="bad" size="sm" onClick={onRemove}>
          제거
        </Button>
      </div>
      <div className="set-pair">
        <label className="set-row">
          <span>이름</span>
          <span className="set-input">
            <input
              className="field"
              value={draft.name}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          </span>
        </label>
        <label className="set-row">
          <span>주소 (Base URL)</span>
          <span className="set-input">
            <input
              className="field"
              value={draft.base_url}
              spellCheck={false}
              placeholder="https://api.example.com/v1"
              onChange={(e) => onChange({ base_url: e.target.value })}
            />
          </span>
        </label>
      </div>
      <div className="set-row">
        <span>API Key</span>
        <KeyInput
          label={`${draft.name} API Key`}
          configured={draft.configured}
          masked={draft.masked}
          value={draft.apiKey}
          cleared={draft.clearKey}
          onChange={(v) => onChange({ apiKey: v })}
          onClear={(c) => onChange({ clearKey: c, apiKey: "" })}
        />
      </div>
      <div className="set-row">
        <span>사용할 모델</span>
        {draft.models.length > 0 && (
          <div className="chips">
            {draft.models.map((m) => (
              <span key={m} className="chip">
                {m}
                <IconButton
                  label={`${m} 빼기`}
                  className="!size-8"
                  onClick={() => onChange({ models: draft.models.filter((x) => x !== m) })}
                >
                  <X />
                </IconButton>
              </span>
            ))}
          </div>
        )}
        <div className="set-input">
          <input
            className="field"
            aria-label="모델 이름"
            list={listId}
            value={typed}
            spellCheck={false}
            placeholder="모델 이름 입력 후 추가"
            onChange={(e) => {
              const v = e.target.value;
              // picking from the list sets a full known name at once
              if (found.includes(v) && Math.abs(v.length - typed.length) > 1) addModel(v);
              else setTyped(v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isComposing(e)) {
                e.preventDefault();
                addModel(typed);
              }
            }}
          />
          <datalist id={listId}>
            {found
              .filter((m) => !draft.models.includes(m))
              .map((m) => (
                <option key={m} value={m} />
              ))}
          </datalist>
          <Button size="sm" onClick={() => addModel(typed)} disabled={!typed.trim()}>
            추가
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void loadModels()}>
            목록 불러오기
          </Button>
        </div>
        {listState && <span className="muted">{listState}</span>}
      </div>
    </div>
  );
}

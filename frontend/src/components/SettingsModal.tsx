import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { PROVIDER_PRESETS } from "../lib/providerPresets";
import type { ModelCaps, SettingsData, TestRequest } from "../types";
import { ProviderCard, type ProviderDraft } from "./ProviderCard";
import { CapBadges, SecretField, TestStatus, type TestState } from "./SettingsFields";

const BUILTIN = [
  { target: "openai", title: "OpenAI", keys: ["OPENAI_API_KEY"] },
  { target: "exaone", title: "EXAONE", keys: ["EXAONE_API_KEY"] },
] as const;
const SEARCH = [
  { target: "naver", title: "Naver", keys: ["NAVER_CLIENT_ID", "NAVER_CLIENT_SECRET"] },
  { target: "brave", title: "Brave", keys: ["BRAVE_SEARCH_API_KEY"] },
] as const;

type KeyService = (typeof BUILTIN)[number] | (typeof SEARCH)[number];

const CUSTOM = "custom";

export function SettingsModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [data, setData] = useState<SettingsData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [cleared, setCleared] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<ProviderDraft[]>([]);
  const [baseUrl, setBaseUrl] = useState("");
  const [localModels, setLocalModels] = useState<ModelCaps[]>([]);
  const [scanText, setScanText] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, TestState>>({});
  const [testingAll, setTestingAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Bumped when a field changes so that a late answer for old values is ignored.
  const versions = useRef<Record<string, number>>({});

  const loadLocalModels = useCallback(async (url: string) => {
    try {
      const res = await api.testConnection({ target: "local", base_url: url, list_only: true });
      setLocalModels(res.models);
    } catch {
      setLocalModels([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void api
      .settings()
      .then((s) => {
        if (cancelled) return;
        setData(s);
        setBaseUrl(s.local.base_url);
        setDrafts(s.providers.map((p) => ({ ...p, uid: p.id, apiKey: "", clearKey: false })));
        void loadLocalModels(s.local.base_url);
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError((e as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, [loadLocalModels]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  /** Forget a result as soon as the values behind it change. */
  const invalidate = (id: string) => {
    versions.current[id] = (versions.current[id] ?? 0) + 1;
    setResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };
  const serviceOf = (name: string): string =>
    [...BUILTIN, ...SEARCH].find((s) => (s.keys as readonly string[]).includes(name))?.target ??
    "local";

  const secretState = {
    inputs,
    cleared,
    setInput: (name: string, value: string) => {
      setInputs((p) => ({ ...p, [name]: value }));
      invalidate(serviceOf(name));
    },
    setClear: (name: string, clear: boolean) => {
      setInputs((p) => ({ ...p, [name]: "" }));
      setCleared((prev) => {
        const next = new Set(prev);
        if (clear) next.add(name);
        else next.delete(name);
        return next;
      });
      invalidate(serviceOf(name));
    },
  };

  const updateDraft = (uid: string, patch: Partial<ProviderDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.uid === uid ? { ...d, ...patch } : d)));
    invalidate(uid);
  };
  const addDraft = (choice: string) => {
    const preset = PROVIDER_PRESETS.find((p) => p.name === choice);
    setDrafts((prev) => [
      ...prev,
      {
        uid: `new-${Date.now()}`,
        id: null,
        name: preset?.name ?? "",
        base_url: preset?.base_url ?? "",
        models: [],
        apiKey: "",
        clearKey: false,
        configured: false,
        masked: "",
      },
    ]);
  };

  const runTest = async (id: string, body: TestRequest) => {
    const version = (versions.current[id] ?? 0) + 1;
    versions.current[id] = version;
    setResults((p) => ({ ...p, [id]: { state: "testing" } }));
    let next: TestState;
    try {
      const res = await api.testConnection(body);
      if (versions.current[id] !== version) return;
      if (id === "local") setLocalModels(res.models);
      next = {
        state: res.ok ? "ok" : "bad",
        text: res.ok ? `${res.message} (${(res.ms / 1000).toFixed(1)}초)` : res.message,
      };
    } catch (e) {
      next = { state: "bad", text: (e as Error).message };
    }
    if (versions.current[id] === version) setResults((p) => ({ ...p, [id]: next }));
  };

  const typed = (names: readonly string[]) =>
    Object.fromEntries(
      names.map((n) => [n, (inputs[n] ?? "").trim()] as const).filter(([, v]) => v),
    );
  const secret = (name: string) => data?.secrets.find((s) => s.name === name);
  const hasValue = (name: string) =>
    !cleared.has(name) && (!!(inputs[name] ?? "").trim() || !!secret(name)?.configured);

  const testService = (s: KeyService) =>
    runTest(s.target, { target: s.target, values: typed(s.keys) });
  const testLocal = () =>
    runTest("local", {
      target: "local",
      base_url: baseUrl.trim(),
      values: typed(["LOCAL_API_KEY"]),
    });
  const testLocalModel = (model: string) =>
    runTest(`local:${model}`, {
      target: "local",
      base_url: baseUrl.trim(),
      values: typed(["LOCAL_API_KEY"]),
      model,
    });
  const testDraft = (d: ProviderDraft) =>
    runTest(d.uid, {
      target: "custom",
      base_url: d.base_url,
      api_key: d.apiKey.trim(),
      provider_id: d.clearKey ? null : d.id,
      model: d.models[0],
    });

  const testAll = async () => {
    setTestingAll(true);
    await Promise.all([
      ...[...BUILTIN, ...SEARCH].filter((s) => s.keys.some(hasValue)).map(testService),
      ...drafts.map(testDraft),
      testLocal(),
    ]);
    setTestingAll(false);
  };

  const scan = async () => {
    setScanText("찾는 중…");
    try {
      const { servers } = await api.scanLocal();
      if (servers.length === 0) {
        setScanText("실행 중인 로컬 서버를 찾지 못했습니다. Ollama 등을 먼저 실행하세요.");
        return;
      }
      setScanText(`찾음: ${servers.map((s) => `${s.name} (모델 ${s.count}개)`).join(", ")}`);
      changeBaseUrl(servers[0].base_url);
      void loadLocalModels(servers[0].base_url);
    } catch (e) {
      setScanText((e as Error).message);
    }
  };
  const changeBaseUrl = (url: string) => {
    setBaseUrl(url);
    localModels.forEach((m) => invalidate(`local:${m.name}`));
    setLocalModels([]);
    invalidate("local");
  };

  const save = async () => {
    if (!data) return;
    const values: Record<string, string | null> = {};
    for (const s of data.secrets) {
      const value = (inputs[s.name] ?? "").trim();
      if (cleared.has(s.name)) values[s.name] = null;
      else if (value) values[s.name] = value;
    }
    const url = baseUrl.trim();
    values.LOCAL_BASE_URL = url && url !== data.local.default_base_url ? url : null;
    setSaving(true);
    setSaveError(null);
    try {
      await api.saveSettings(
        values,
        drafts.map((d) => ({
          id: d.id,
          name: d.name,
          base_url: d.base_url,
          models: d.models,
          api_key: d.apiKey.trim() || null,
          clear_key: d.clearKey,
        })),
      );
      onSaved();
      onClose();
    } catch (e) {
      setSaveError(errorText(e as Error));
    } finally {
      setSaving(false);
    }
  };

  const keyCard = (s: KeyService) => (
    <div key={s.target} className="api-card">
      <div className="api-card-head">
        <strong>{s.title}</strong>
        {results[s.target] ? (
          <TestStatus result={results[s.target]} />
        ) : (
          !s.keys.some(hasValue) && <span className="muted">키 없음</span>
        )}
        <span className="spacer" />
        <button
          type="button"
          className="set-link"
          onClick={() => void testService(s)}
          disabled={!s.keys.some(hasValue)}
        >
          테스트
        </button>
      </div>
      {s.keys.map((name) => {
        const item = secret(name);
        const label = s.keys.length > 1 ? item?.label.replace(`${s.title} `, "") : undefined;
        return item && <SecretField key={name} item={item} label={label} state={secretState} />;
      })}
    </div>
  );
  const localKey = secret("LOCAL_API_KEY");

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="설정">
        <div className="modal-head">
          <h2>설정</h2>
          <button type="button" className="icon-btn" onClick={onClose} title="닫기">
            ✕
          </button>
        </div>

        <div className="modal-body">
          {loadError && <div className="error">⚠ {loadError}</div>}
          {!data && !loadError && <div className="muted">불러오는 중…</div>}
          {data && (
            <>
              <section className="set-section">
                <h3>API 모델</h3>
                {BUILTIN.map(keyCard)}
                {drafts.map((d) => (
                  <ProviderCard
                    key={d.uid}
                    draft={d}
                    result={results[d.uid]}
                    onChange={(patch) => updateDraft(d.uid, patch)}
                    onRemove={() => setDrafts((prev) => prev.filter((x) => x.uid !== d.uid))}
                    onTest={() => void testDraft(d)}
                  />
                ))}
                <select
                  className="add-api"
                  aria-label="다른 API 추가"
                  value=""
                  onChange={(e) => addDraft(e.target.value)}
                >
                  <option value="" disabled>
                    ＋ 다른 API 추가…
                  </option>
                  {PROVIDER_PRESETS.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                  <option value={CUSTOM}>직접 입력 (OpenAI 호환 API)</option>
                </select>
              </section>

              <section className="set-section">
                <h3>로컬 LLM</h3>
                <div className="api-card">
                  <div className="api-card-head">
                    <strong>로컬 서버</strong>
                    <TestStatus result={results.local} />
                    <span className="spacer" />
                    <button type="button" className="set-link" onClick={() => void scan()}>
                      자동 찾기
                    </button>
                    <button type="button" className="set-link" onClick={() => void testLocal()}>
                      테스트
                    </button>
                  </div>
                  {scanText && <div className="muted">{scanText}</div>}
                  <label className="set-row">
                    <span className="set-label">주소 (Ollama, LM Studio, llama.cpp, vLLM 등)</span>
                    <span className="set-input">
                      <input
                        value={baseUrl}
                        spellCheck={false}
                        placeholder={data.local.default_base_url}
                        onChange={(e) => changeBaseUrl(e.target.value)}
                        onBlur={() => void loadLocalModels(baseUrl.trim())}
                      />
                    </span>
                  </label>
                  {localKey && (
                    <SecretField item={localKey} label="API Key (선택)" state={secretState} />
                  )}
                  {localModels.length > 0 && (
                    <ul className="local-models">
                      {localModels.map((m) => (
                        <li key={m.name}>
                          <span className="local-name">{m.name}</span>
                          <CapBadges model={m} />
                          <span className="spacer" />
                          <TestStatus result={results[`local:${m.name}`]} />
                          <button
                            type="button"
                            className="set-link"
                            onClick={() => void testLocalModel(m.name)}
                          >
                            응답 테스트
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="set-section">
                <h3>웹 검색</h3>
                {SEARCH.map(keyCard)}
              </section>
            </>
          )}
        </div>

        <div className="modal-foot">
          <button
            type="button"
            className="btn"
            onClick={() => void testAll()}
            disabled={!data || testingAll}
          >
            {testingAll ? "테스트 중…" : "전체 연결 테스트"}
          </button>
          <span className="spacer">
            {saveError && <span className="test-status bad">✕ {saveError}</span>}
          </span>
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => void save()}
            disabled={!data || saving}
          >
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** "400 {"detail":"..."}" -> the detail text */
function errorText(e: Error): string {
  const body = e.message.replace(/^\d+ /, "");
  try {
    const detail = (JSON.parse(body) as { detail?: unknown }).detail;
    return typeof detail === "string" ? detail : e.message;
  } catch {
    return e.message;
  }
}

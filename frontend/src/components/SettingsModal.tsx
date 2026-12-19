import { Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import { PROVIDER_PRESETS } from "../lib/providerPresets";
import type { ModelCaps, SettingsData, TestRequest } from "../types";
import { ask, toast } from "./Feedback";
import { ProviderCard, type ProviderDraft } from "./ProviderCard";
import { CapBadges, SecretField, TestStatus, type TestState } from "./SettingsFields";
import { Button, IconButton } from "./ui/button";
import { Dialog, DialogTitle } from "./ui/dialog";
import { Menu, MenuContent, MenuItem, MenuLine, MenuTrigger } from "./ui/menu";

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

const PANES = [
  { name: "모델 API", lead: "키는 이 컴퓨터에만 저장됩니다." },
  {
    name: "로컬 모델",
    lead: "Ollama, LM Studio, llama.cpp, vLLM처럼 이 컴퓨터에서 실행하는 모델을 씁니다.",
  },
  { name: "웹 검색", lead: "키가 없어도 기본 검색은 동작합니다." },
];

const draftValues = (drafts: ProviderDraft[]) =>
  JSON.stringify(
    drafts.map((d) => [d.id, d.name, d.base_url, d.models, d.apiKey.trim(), d.clearKey]),
  );

export default function SettingsModal({
  initialPane,
  onClose,
}: {
  initialPane: number;
  onClose: () => void;
}) {
  const [pane, setPane] = useState(initialPane);
  const [savedDrafts, setSavedDrafts] = useState("[]");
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
        const loaded = s.providers.map((p) => ({ ...p, uid: p.id, apiKey: "", clearKey: false }));
        setDrafts(loaded);
        setSavedDrafts(draftValues(loaded));
        void loadLocalModels(s.local.base_url);
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError((e as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, [loadLocalModels]);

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
      toast("저장했습니다");
      onClose();
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const dirty =
    !!data &&
    (Object.values(inputs).some((v) => v.trim()) ||
      cleared.size > 0 ||
      baseUrl.trim() !== data.local.base_url ||
      draftValues(drafts) !== savedDrafts);
  const close = async () => {
    if (dirty) {
      const choice = await ask(
        "저장하지 않은 변경이 있습니다",
        "지금 닫으면 입력한 내용이 사라집니다.",
        [
          { value: "drop", label: "버리기", variant: "bad" },
          { value: "stay", label: "계속 편집", variant: "line" },
          { value: "save", label: "저장", variant: "main" },
        ],
      );
      if (choice === "save") return save();
      if (choice !== "drop") return;
    }
    onClose();
  };

  const keyCard = (s: KeyService) => (
    <div key={s.target} className="svc">
      <div className="svc-head">
        <strong>{s.title}</strong>
        {results[s.target] ? (
          <TestStatus result={results[s.target]} />
        ) : (
          !s.keys.some(hasValue) && <span className="muted">키 없음</span>
        )}
        <span className="flex-1" />
        <Button size="sm" onClick={() => void testService(s)} disabled={!s.keys.some(hasValue)}>
          확인
        </Button>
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
    <Dialog
      className="settings"
      onDismiss={() => void close()}
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).focus();
      }}
    >
      <header>
        <DialogTitle>설정</DialogTitle>
        <IconButton label="설정 닫기" onClick={() => void close()}>
          <X />
        </IconButton>
      </header>
      <nav>
        {PANES.map((p, i) => (
          <button key={p.name} type="button" aria-current={i === pane} onClick={() => setPane(i)}>
            {p.name}
          </button>
        ))}
      </nav>
      <div className="panes">
        <p className="muted mt-1.5">{PANES[pane].lead}</p>
        {loadError && <p className="error mt-2">{loadError}</p>}
        {!data && !loadError && <p className="muted mt-2">불러오는 중…</p>}
        {data && pane === 0 && (
          <>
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
            <Menu>
              <MenuTrigger asChild>
                <Button variant="ghost" className="mt-3 -ml-3">
                  <Plus />
                  다른 API 추가
                </Button>
              </MenuTrigger>
              <MenuContent className="many" onCloseAutoFocus={(e) => e.preventDefault()}>
                {PROVIDER_PRESETS.map((p) => (
                  <MenuItem key={p.name} onSelect={() => addDraft(p.name)}>
                    {p.name}
                  </MenuItem>
                ))}
                <MenuLine />
                <MenuItem onSelect={() => addDraft(CUSTOM)}>직접 입력 (OpenAI 호환)</MenuItem>
              </MenuContent>
            </Menu>
          </>
        )}
        {data && pane === 1 && (
          <div className="svc">
            <div className="svc-head">
              <strong>로컬 서버</strong>
              <TestStatus result={results.local} />
              <span className="flex-1" />
              <Button size="sm" onClick={() => void scan()}>
                자동 찾기
              </Button>
              <Button size="sm" onClick={() => void testLocal()}>
                확인
              </Button>
            </div>
            {scanText && <p className="muted">{scanText}</p>}
            <label className="set-row">
              주소
              <span className="set-input">
                <input
                  className="field"
                  value={baseUrl}
                  spellCheck={false}
                  placeholder={data.local.default_base_url}
                  onChange={(e) => changeBaseUrl(e.target.value)}
                  onBlur={() => void loadLocalModels(baseUrl.trim())}
                />
              </span>
            </label>
            {localKey && <SecretField item={localKey} label="API 키 (선택)" state={secretState} />}
            {localModels.length > 0 && (
              <ul className="mt-4">
                {localModels.map((m) => (
                  <li
                    key={m.name}
                    className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-1.5"
                  >
                    <span className="font-medium">{m.name}</span>
                    <CapBadges model={m} />
                    <span className="flex-1" />
                    <TestStatus result={results[`local:${m.name}`]} />
                    <Button variant="ghost" size="sm" onClick={() => void testLocalModel(m.name)}>
                      응답 확인
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {data && pane === 2 && SEARCH.map(keyCard)}
      </div>
      <footer>
        <Button variant="ghost" onClick={() => void testAll()} disabled={!data || testingAll}>
          {testingAll ? "확인하는 중" : "모두 확인"}
        </Button>
        <span className="flex-1 text-sm text-soft" role="status">
          {saveError ? (
            <span className="text-bad">{saveError}</span>
          ) : (
            dirty && "저장하지 않은 변경이 있습니다"
          )}
        </span>
        <Button variant="ghost" onClick={() => void close()}>
          취소
        </Button>
        <Button variant="main" onClick={() => void save()} disabled={!dirty || saving}>
          {saving ? "저장 중" : "저장"}
        </Button>
      </footer>
    </Dialog>
  );
}

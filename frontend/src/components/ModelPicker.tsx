import { Check, ChevronDown, RefreshCw, Search } from "lucide-react";
import { Popover } from "radix-ui";
import { Fragment, useState } from "react";
import { EFFORT_LABEL, groupModels, modelName } from "../lib/models";
import { isComposing } from "../lib/utils";
import type { Meta } from "../types";
import { IconButton } from "./ui/button";

export function ModelPicker({
  meta,
  model,
  effort,
  onModel,
  onEffort,
  onRefresh,
  onNeedKey,
  onDone,
}: {
  meta: Meta;
  model: string;
  effort: string;
  onModel: (id: string) => void;
  onEffort: (effort: string) => void;
  onRefresh: () => Promise<void>;
  onNeedKey: () => void;
  /** a model was picked: the cursor goes back to the input box */
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  if (!meta.models.some((m) => m.available)) {
    return (
      <button type="button" className="pick" onClick={onNeedKey}>
        <b>모델 연결하기</b>
        <ChevronDown aria-hidden />
      </button>
    );
  }

  const q = query.trim().toLowerCase();
  const groups = groupModels(meta).map((g, i, all) => ({
    ...g,
    local: i === all.length - 1,
    models: g.models.filter((m) => `${g.label} ${m.label}`.toLowerCase().includes(q)),
  }));
  const first = groups.flatMap((g) => g.models).find((m) => m.available);
  const pick = (id: string, available: boolean) => {
    setOpen(false);
    if (!available) return onNeedKey();
    onModel(id);
    onDone();
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        setQuery("");
      }}
    >
      <Popover.Trigger className="pick" aria-label="모델과 생각 깊이 고르기">
        <b>{modelName(meta, model)}</b>
        <span>{EFFORT_LABEL[effort] ?? effort}</span>
        <ChevronDown aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="모델과 생각 깊이"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="glass z-50 w-80 rounded-xl p-1.5 outline-none"
          style={{ maxWidth: "calc(100vw - 24px)" }}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const items = [
              ...e.currentTarget.querySelectorAll<HTMLElement>("input, .options > button"),
            ];
            const at = items.indexOf(document.activeElement as HTMLElement);
            const step = e.key === "ArrowDown" ? 1 : -1;
            items[(at + step + items.length) % items.length]?.focus();
          }}
        >
          <label className="side-row find mb-1 !rounded-none border-b border-line !bg-transparent !shadow-none">
            <Search aria-hidden />
            <input
              placeholder="모델 찾기"
              aria-label="모델 찾기"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !isComposing(e) && first) {
                  e.preventDefault();
                  pick(first.id, true);
                }
              }}
            />
          </label>
          <div className="options">
            {groups.map((g) =>
              g.models.length === 0 && (q || !g.local) ? null : (
                <Fragment key={g.label}>
                  <h4>
                    {g.label}
                    {g.local && (
                      <IconButton
                        label={
                          meta.local.error
                            ? `로컬 모델 다시 찾기 (연결 실패: ${meta.local.error})`
                            : "로컬 모델 다시 찾기"
                        }
                        className="!size-[30px] pointer-coarse:!size-11 [&_svg]:!size-[15px]"
                        disabled={refreshing}
                        onClick={() => {
                          setRefreshing(true);
                          void onRefresh().finally(() => setRefreshing(false));
                        }}
                      >
                        <RefreshCw className={refreshing ? "animate-spin" : ""} />
                      </IconButton>
                    )}
                  </h4>
                  {g.models.map((m) => (
                    <button key={m.id} type="button" onClick={() => pick(m.id, m.available)}>
                      <span>{m.label}</span>
                      {!m.available && <small>키 넣기</small>}
                      {m.id === model && <Check aria-label="사용 중" />}
                    </button>
                  ))}
                </Fragment>
              ),
            )}
          </div>
          <div className="mt-1.5 border-t border-line px-2 pt-2.5 pb-1.5 text-sm">
            생각 깊이
            <div className="seg mt-1.5 !flex" role="radiogroup" aria-label="생각 깊이">
              {meta.efforts.map((e) => (
                <button
                  key={e}
                  type="button"
                  role="radio"
                  className="flex-1 !px-0"
                  aria-checked={e === effort}
                  onClick={() => onEffort(e)}
                >
                  {EFFORT_LABEL[e] ?? e}
                </button>
              ))}
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

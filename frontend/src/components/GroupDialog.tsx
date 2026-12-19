import { useState } from "react";
import { isComposing } from "../lib/utils";
import type { GroupInput } from "../types";
import { ask } from "./Feedback";
import { GROUP_COLORS, GroupIcon } from "./icons";
import { Button } from "./ui/button";
import { Dialog, DialogTitle } from "./ui/dialog";

export function GroupDialog({
  initial,
  isNew,
  onSave,
  onClose,
}: {
  initial: GroupInput;
  isNew: boolean;
  /** resolves to false when it could not be saved; the window then stays open */
  onSave: (group: GroupInput) => Promise<boolean>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.color);
  const [instructions, setInstructions] = useState(initial.instructions);
  const [saving, setSaving] = useState(false);
  const dirty =
    name.trim() !== initial.name ||
    instructions.trim() !== initial.instructions ||
    (!isNew && color !== initial.color);

  const close = async () => {
    if (dirty) {
      const choice = await ask(
        "저장하지 않은 변경이 있습니다",
        "지금 닫으면 입력한 내용이 사라집니다.",
        [
          { value: "drop", label: "버리기", variant: "bad" },
          { value: "stay", label: "계속 편집", variant: "line" },
        ],
      );
      if (choice !== "drop") return;
    }
    onClose();
  };
  const save = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    const ok = await onSave({ name: name.trim(), color, instructions: instructions.trim() });
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog className="max-w-[min(480px,calc(100vw-32px))] p-6" onDismiss={() => void close()}>
      <DialogTitle>{isNew ? "새 그룹" : "그룹 설정"}</DialogTitle>
      <label className="set-row">
        이름
        <input
          className="field text-ink"
          autoFocus
          maxLength={60}
          autoComplete="off"
          placeholder="예: 매출 보고"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !isComposing(e)) {
              e.preventDefault();
              void save();
            }
          }}
        />
      </label>
      <div className="set-row">
        색
        <div className="flex gap-2" role="radiogroup" aria-label="그룹 색">
          {GROUP_COLORS.map((label, i) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={i === color}
              aria-label={label}
              title={label}
              className="grid size-9 place-items-center !rounded-full aria-checked:shadow-[inset_0_0_0_2px_var(--ink)] pointer-coarse:size-11"
              onClick={() => setColor(i)}
            >
              <GroupIcon color={i} filled />
            </button>
          ))}
        </div>
      </div>
      <label className="set-row">
        공통 지침 (선택)
        <textarea
          className="field text-ink"
          maxLength={4000}
          placeholder="예: 존댓말로 답하고, 표를 먼저 보여 줘"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
        />
      </label>
      <p className="mt-1.5 text-[13px] text-soft">
        이 그룹의 모든 대화에 다음 답변부터 적용됩니다. 대화를 빼면 적용되지 않습니다.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => void close()}>
          취소
        </Button>
        <Button
          variant="main"
          disabled={!name.trim() || saving || !dirty}
          onClick={() => void save()}
        >
          {isNew ? "만들기" : "저장"}
        </Button>
      </div>
    </Dialog>
  );
}

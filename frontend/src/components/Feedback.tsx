import { useSyncExternalStore } from "react";
import { Button, type ButtonVariant } from "./ui/button";
import { Dialog, DialogTitle } from "./ui/dialog";

interface Toast {
  id: number;
  text: string;
  action?: string;
  onAction?: () => void;
  /** runs when the toast goes away without its action being used */
  onClose?: () => void;
}

interface Choice {
  value: string;
  label: string;
  variant: ButtonVariant;
}

interface Question {
  title: string;
  text: string;
  choices: Choice[];
  resolve: (value: string | null) => void;
}

let toastNow: Toast | null = null;
let question: Question | null = null;
let timer: number | undefined;
let count = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const notify = () => listeners.forEach((fn) => fn());

function closeToast(used = false): void {
  const old = toastNow;
  if (!old) return;
  clearTimeout(timer);
  toastNow = null;
  notify();
  if (used) old.onAction?.();
  else old.onClose?.();
}
if (typeof window !== "undefined") window.addEventListener("pagehide", () => closeToast());

/** Short message above the input box; with an action it stays long enough to be used. */
export function toast(text: string, options: Omit<Toast, "id" | "text"> = {}): void {
  closeToast();
  toastNow = { id: ++count, text, ...options };
  notify();
  timer = window.setTimeout(() => closeToast(), options.action ? 7000 : 2600);
}

/** Ask before something is lost. Resolves to the chosen value, or null when dismissed. */
export function ask(title: string, text: string, choices: Choice[]): Promise<string | null> {
  question?.resolve(null);
  return new Promise((resolve) => {
    question = { title, text, choices, resolve };
    notify();
  });
}

function answer(value: string | null): void {
  const old = question;
  question = null;
  notify();
  old?.resolve(value);
}

export function ToastView() {
  const t = useSyncExternalStore(subscribe, () => toastNow);
  return (
    <div role="status" className="toast-slot">
      {t && (
        <div key={t.id} className="toast">
          <span>{t.text}</span>
          {t.action && (
            <button type="button" onClick={() => closeToast(true)}>
              {t.action}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function QuestionView() {
  const q = useSyncExternalStore(subscribe, () => question);
  if (!q) return null;
  return (
    <Dialog
      role="alertdialog"
      className="max-w-[min(420px,calc(100vw-32px))] p-6"
      onDismiss={() => answer(null)}
    >
      <DialogTitle>{q.title}</DialogTitle>
      <p className="mt-1.5 mb-5 text-[15px] text-soft">{q.text}</p>
      <div className="flex flex-wrap justify-end gap-2">
        {q.choices.map((c) => (
          <Button
            key={c.value}
            variant={c.variant}
            autoFocus={c.variant === "line"}
            onClick={() => answer(c.value)}
          >
            {c.label}
          </Button>
        ))}
      </div>
    </Dialog>
  );
}

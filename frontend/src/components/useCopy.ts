import { useState } from "react";
import { toast } from "./Feedback";

/** [just copied, copy]: the flag turns off again shortly after. */
export function useCopy(): [boolean, (text: string) => Promise<void>] {
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      toast("복사하지 못했습니다. 직접 선택해 복사해 주세요.");
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  return [copied, copy];
}

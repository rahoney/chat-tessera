import { Dialog as D } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

/**
 * Modal window. `onDismiss` is called for Esc and clicks outside, so the caller can ask about
 * unsaved input before closing.
 */
export function Dialog({
  onDismiss,
  className,
  children,
  ...props
}: ComponentProps<typeof D.Content> & { onDismiss: () => void }) {
  return (
    <D.Root open onOpenChange={(open) => !open && onDismiss()}>
      <D.Portal>
        <D.Overlay className="dialog-veil fixed inset-0 z-40 bg-veil" />
        <D.Content aria-describedby={undefined} className={cn("dialog", className)} {...props}>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof D.Title>) {
  return <D.Title className={cn("text-lg font-semibold", className)} {...props} />;
}

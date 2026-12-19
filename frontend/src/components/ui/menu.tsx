import { ChevronRight } from "lucide-react";
import { DropdownMenu as M } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";

const row =
  "flex min-h-[38px] w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1 text-[15px] outline-none data-highlighted:bg-fill data-[state=open]:bg-fill pointer-coarse:min-h-11 [&_svg]:size-[18px] [&_svg]:shrink-0";

/** Not modal, so one click outside both closes the menu and reaches its target. */
export function Menu(props: ComponentProps<typeof M.Root>) {
  return <M.Root modal={false} {...props} />;
}
export const MenuTrigger = M.Trigger;

export function MenuContent({ className, ...props }: ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        align="start"
        sideOffset={6}
        collisionPadding={12}
        className={cn("glass z-50 min-w-44 rounded-xl p-1.5", className)}
        {...props}
      />
    </M.Portal>
  );
}

export function MenuItem({
  bad,
  className,
  ...props
}: ComponentProps<typeof M.Item> & { bad?: boolean }) {
  return <M.Item className={cn(row, bad && "text-bad", className)} {...props} />;
}

export function MenuLine() {
  return <M.Separator className="mx-1 my-1.5 h-px bg-line" />;
}

/** An item that unfolds another list beside it on hover, click or the right arrow key. */
export function SubMenu({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <M.Sub>
      <M.SubTrigger className={row}>
        {label}
        <ChevronRight className="ml-auto !size-[15px] text-soft" />
      </M.SubTrigger>
      <M.Portal>
        <M.SubContent
          collisionPadding={8}
          alignOffset={-6}
          className="glass z-50 w-[260px] rounded-xl p-1.5"
        >
          {children}
        </M.SubContent>
      </M.Portal>
    </M.Sub>
  );
}

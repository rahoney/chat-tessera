import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition active:not-disabled:scale-[.97] disabled:cursor-default disabled:opacity-45 [&_svg]:size-[18px] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        main: "bg-jjok text-on-jjok hover:not-disabled:opacity-90",
        line: "border border-line hover:not-disabled:bg-fill",
        ghost: "hover:not-disabled:bg-fill",
        bad: "text-bad hover:not-disabled:bg-fill",
        icon: "text-soft hover:not-disabled:bg-fill hover:not-disabled:text-ink",
      },
      size: {
        md: "h-10 px-4 text-[15px] pointer-coarse:min-h-11",
        sm: "h-9 px-3 text-sm pointer-coarse:min-h-11",
        icon: "size-9 pointer-coarse:size-11",
      },
    },
    defaultVariants: { variant: "line", size: "md" },
  },
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;

export function Button({
  className,
  variant,
  size,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return (
    <button type="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

/** Icon-only button: `label` is read aloud and shown as the tooltip. */
export function IconButton({ label, ...props }: ComponentProps<"button"> & { label: string }) {
  return <Button variant="icon" size="icon" aria-label={label} title={label} {...props} />;
}

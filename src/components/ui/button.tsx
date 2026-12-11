import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "ui-btn inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-(--ui-control-radius) text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "ui-btn-primary bg-brand-600 text-white shadow-sm hover:bg-brand-700",
        dark: "ui-btn-dark bg-ink-900 text-white shadow-sm hover:bg-ink-800",
        outline: "ui-btn-outline border border-ink-200 bg-white text-ink-800 hover:bg-ink-50",
        ghost: "ui-btn-ghost text-ink-600 hover:bg-ink-100 hover:text-ink-900",
      },
      size: {
        sm: "ui-btn-sm h-8 px-3 text-xs",
        md: "ui-btn-md h-(--ui-control-h) px-4",
        icon: "ui-btn-icon h-8 w-8",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

/** A link that looks like a button (e.g. the "New …" action that opens a page). */
export function LinkButton({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof Link> & VariantProps<typeof buttonVariants>) {
  return <Link className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

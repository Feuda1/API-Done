import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
};

export const Input = ({ className, label, hint, id, ...props }: InputProps) => {
  const inputId = id ?? props.name;

  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-text-muted" htmlFor={inputId}>
      {label && <span>{label}</span>}
      <input
        id={inputId}
        className={cn(
          "h-11 w-full rounded-xl border border-border bg-surface-muted px-4 text-base text-text placeholder:text-text-muted/70 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
          className,
        )}
        {...props}
      />
      {hint && <span className="text-xs font-normal text-text-subtle">{hint}</span>}
    </label>
  );
};

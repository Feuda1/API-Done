import type { TextareaHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  hint?: string;
};

export const Textarea = ({ className, label, hint, id, ...props }: TextareaProps) => {
  const textareaId = id ?? props.name;

  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-text-muted" htmlFor={textareaId}>
      {label && <span>{label}</span>}
      <textarea
        id={textareaId}
        className={cn(
          "min-h-[88px] rounded-2xl border border-border bg-surface-muted px-4 py-3 text-base text-text placeholder:text-text-muted/70 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
          className,
        )}
        {...props}
      />
      {hint && <span className="text-xs font-normal text-text-subtle">{hint}</span>}
    </label>
  );
};

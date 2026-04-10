import type { ButtonHTMLAttributes, MouseEvent } from "react";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { copyToClipboard, cn } from "../../lib/utils";

type CopyButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  value: string;
  hideLabel?: boolean;
  accent?: boolean;
};

export const CopyButton = ({ value, className, onClick, hideLabel, accent, ...props }: CopyButtonProps) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await copyToClipboard(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    await handleCopy();
  };

  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border/80 bg-surface-highlight text-xs font-medium text-text-muted transition hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
        hideLabel ? "h-8 w-8 justify-center px-0" : "h-8 px-3",
        accent && "border-accent/40 bg-accent/10 text-accent hover:bg-accent/20 hover:text-white",
        className,
      )}
      onClick={handleClick}
      {...props}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
      {!hideLabel && (copied ? "Скопировано" : "Скопировать")}
    </button>
  );
};

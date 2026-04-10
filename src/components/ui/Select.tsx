import { useState, type SelectHTMLAttributes } from "react";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "../../lib/utils";

type Option = {
  label: string;
  value: string;
};

type SelectProps = {
  label?: string;
  options: Option[];
  placeholder?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
  value?: string;
  helper?: string;
} & Omit<SelectHTMLAttributes<HTMLButtonElement>, "onChange" | "value" | "type">;

export const Select = ({
  label,
  options,
  placeholder = "Не выбрано",
  disabled,
  onChange,
  value,
  helper,
  className,
}: SelectProps) => {
  const [open, setOpen] = useState(false);

  const selected = options.find((option) => option.value === value);

  const handleSelect = (optionValue: string) => {
    onChange?.(optionValue);
    setOpen(false);
  };

  return (
    <div className={cn("flex flex-col gap-2 text-sm font-medium text-text-muted", className)}>
      {label && <span>{label}</span>}
      <div className="relative">
        <button
          type="button"
          className={cn(
            "flex h-11 w-full items-center justify-between rounded-xl border border-border bg-surface-muted px-4 text-base text-text transition focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
            disabled && "cursor-not-allowed opacity-50",
          )}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          disabled={disabled}
        >
          <span className="truncate">{selected?.label ?? placeholder}</span>
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        </button>

        {open && (
          <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-2xl border border-border/60 bg-surface shadow-xl">
            {options.length === 0 ? (
              <div className="px-4 py-3 text-sm text-text-muted">Не найдено вариантов</div>
            ) : (
              options.map((option) => {
                const active = option.value === value;
                return (
                  <button
                    type="button"
                    key={option.value}
                    className={cn(
                      "flex w-full items-center justify-between px-4 py-3 text-left text-sm text-text transition hover:bg-surface-highlight",
                      active && "bg-accent/10 text-accent",
                    )}
                    onClick={() => handleSelect(option.value)}
                  >
                    <span className="truncate">{option.label}</span>
                    {active && <Check className="h-4 w-4 text-accent" />}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
      {helper && <span className="text-xs font-normal text-text-subtle">{helper}</span>}
    </div>
  );
};

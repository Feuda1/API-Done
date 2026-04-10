import { Search } from "lucide-react";
import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type SearchInputProps = InputHTMLAttributes<HTMLInputElement>;

export const SearchInput = ({ className, ...props }: SearchInputProps) => (
  <div className={cn("relative flex items-center", className)}>
    <Search className="pointer-events-none absolute left-4 h-4 w-4 text-text-muted" />
    <input
      type="search"
      className="h-11 w-full rounded-xl border border-border bg-surface-muted pl-10 pr-4 text-sm text-text placeholder:text-text-muted/70 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      {...props}
    />
  </div>
);

import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type CardProps = HTMLAttributes<HTMLDivElement>;

export const Card = ({ className, ...props }: CardProps) => (
  <div
    className={cn("rounded-2xl border border-border/60 bg-surface px-6 py-5 shadow-card", className)}
    {...props}
  />
);

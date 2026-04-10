import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type Variant = "primary" | "secondary" | "ghost";
type Size = "sm" | "md" | "lg";

const variantMap: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent/90 shadow-glow",
  secondary: "bg-surface-highlight text-text hover:bg-surface-muted border border-border",
  ghost: "bg-transparent text-text-muted hover:text-text",
};

const sizeMap: Record<Size, string> = {
  sm: "h-9 px-4 text-sm",
  md: "h-11 px-5 text-base",
  lg: "h-12 px-6 text-base",
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  block?: boolean;
};

export const Button = ({
  className,
  variant = "primary",
  size = "md",
  block,
  ...props
}: ButtonProps) => (
  <button
    className={cn(
      "rounded-xl font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/80 disabled:opacity-60 disabled:cursor-not-allowed",
      variantMap[variant],
      sizeMap[size],
      block && "w-full",
      className,
    )}
    {...props}
  />
);

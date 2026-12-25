import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../utilities/format";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "brand" | "link";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  className,
  disabled,
  type = "button",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "ds-btn",
        `ds-btn-${variant}`,
        `ds-btn-${size}`,
        fullWidth && "ds-btn-full",
        className,
      )}
      {...props}
    >
      {loading && <span className="ds-spinner" aria-hidden="true" />}
      {!loading && leftIcon}
      {children}
      {rightIcon}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: "ghost" | "outline" | "secondary" | "danger";
  size?: ButtonSize;
  children: ReactNode;
}

export function IconButton({
  label,
  variant = "ghost",
  size = "md",
  className,
  type = "button",
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={props.title ?? label}
      className={cn("ds-icon-btn", `ds-btn-${variant}`, `ds-icon-btn-${size}`, className)}
      {...props}
    >
      {children}
    </button>
  );
}

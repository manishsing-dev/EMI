import {
  forwardRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "../utilities/format";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "brand"
  | "link";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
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
  },
  ref,
) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-loading={loading ? "true" : undefined}
      className={cn(
        "ds-btn",
        `ds-btn-${variant}`,
        `ds-btn-${size}`,
        fullWidth && "ds-btn-full",
        loading && "is-loading",
        className,
      )}
      {...props}
    >
      {loading ? (
        <span className="ds-spinner" aria-hidden="true" />
      ) : (
        leftIcon && (
          <span className="ds-btn-icon" aria-hidden="true">
            {leftIcon}
          </span>
        )
      )}
      {children != null && <span className="ds-btn-label">{children}</span>}
      {!loading && rightIcon && (
        <span className="ds-btn-icon" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: "ghost" | "outline" | "secondary" | "danger" | "primary";
  size?: ButtonSize;
  loading?: boolean;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      label,
      variant = "ghost",
      size = "md",
      loading = false,
      className,
      disabled,
      type = "button",
      title,
      children,
      ...props
    },
    ref,
  ) {
    const isDisabled = Boolean(disabled || loading);

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-label={label}
        aria-busy={loading || undefined}
        data-loading={loading ? "true" : undefined}
        title={title ?? label}
        className={cn(
          "ds-icon-btn",
          `ds-btn-${variant}`,
          `ds-icon-btn-${size}`,
          loading && "is-loading",
          className,
        )}
        {...props}
      >
        {loading ? (
          <span className="ds-spinner" aria-hidden="true" />
        ) : (
          <span className="ds-btn-icon" aria-hidden="true">
            {children}
          </span>
        )}
      </button>
    );
  },
);
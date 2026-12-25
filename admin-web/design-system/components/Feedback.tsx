import { useEffect, useState, type ReactNode } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Info,
  X,
} from "lucide-react";
import { cn } from "../utilities/format";
import { Button } from "./Button";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

export interface BadgeProps {
  tone?: Tone;
  dot?: boolean;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Badge({
  tone = "neutral",
  dot = false,
  icon,
  className,
  children,
}: BadgeProps) {
  return (
    <span className={cn("ds-badge", `ds-tone-${tone}`, className)}>
      {dot && <span className="ds-badge-dot" aria-hidden="true" />}
      {icon}
      <span>{children}</span>
    </span>
  );
}

const STATUS_MAP: Record<string, { tone: Tone; icon: ReactNode }> = {
  active: { tone: "info", icon: <Info size={12} aria-hidden="true" /> },
  "on track": { tone: "info", icon: <Info size={12} aria-hidden="true" /> },
  "coming up": { tone: "info", icon: <Info size={12} aria-hidden="true" /> },
  qr_generated: { tone: "info", icon: <Info size={12} aria-hidden="true" /> },
  available: {
    tone: "success",
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  completed: {
    tone: "success",
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  paid: {
    tone: "success",
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  verified: {
    tone: "success",
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  device_enrolled: {
    tone: "success",
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  released: {
    tone: "success",
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  approved: {
    tone: "success",
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  recovered: {
    tone: "success",
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  "due today": {
    tone: "warning",
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  partial: {
    tone: "warning",
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  hold: {
    tone: "warning",
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  "review hold": {
    tone: "warning",
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  pending: {
    tone: "warning",
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  pending_scan: {
    tone: "warning",
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  failed_or_skipped_with_reason: {
    tone: "warning",
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  overdue: {
    tone: "danger",
    icon: <AlertCircle size={12} aria-hidden="true" />,
  },
  "date passed": {
    tone: "danger",
    icon: <AlertCircle size={12} aria-hidden="true" />,
  },
  disputed: {
    tone: "danger",
    icon: <AlertCircle size={12} aria-hidden="true" />,
  },
  restricted: {
    tone: "danger",
    icon: <AlertCircle size={12} aria-hidden="true" />,
  },
  lost: { tone: "danger", icon: <AlertCircle size={12} aria-hidden="true" /> },
  stolen: {
    tone: "danger",
    icon: <AlertCircle size={12} aria-hidden="true" />,
  },
  rejected: {
    tone: "danger",
    icon: <AlertCircle size={12} aria-hidden="true" />,
  },
  failed: {
    tone: "danger",
    icon: <AlertCircle size={12} aria-hidden="true" />,
  },
};

export function StatusBadge({
  status,
  label,
  tone,
  className,
}: {
  status: string;
  label?: string;
  tone?: Tone;
  className?: string;
}) {
  const key = status.trim().toLowerCase();
  const mapped = STATUS_MAP[key];
  return (
    <Badge
      tone={tone ?? mapped?.tone ?? "neutral"}
      icon={mapped?.icon}
      className={className}
    >
      {label ?? status}
    </Badge>
  );
}

export function AlertBanner({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "warning"
        ? AlertTriangle
        : tone === "danger"
          ? AlertCircle
          : Info;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("ds-alert", `ds-tone-${tone}`, className)}
    >
      <Icon size={16} aria-hidden="true" className="ds-alert-icon" />
      <div className="ds-alert-body">
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("ds-state-box", className)}>
      <div className="ds-state-icon" aria-hidden="true">
        {icon ?? <Inbox size={20} />}
      </div>
      <p className="ds-state-title">{title}</p>
      {description && <p className="ds-state-desc">{description}</p>}
      {action && <div className="ds-state-action">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load records",
  description,
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div className={cn("ds-state-box ds-state-error", className)} role="alert">
      <div className="ds-state-icon" aria-hidden="true">
        <AlertCircle size={20} />
      </div>
      <p className="ds-state-title">{title}</p>
      {description && <p className="ds-state-desc">{description}</p>}
      {onRetry && (
        <div className="ds-state-action">
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}

export function Skeleton({
  width,
  height,
  className,
}: {
  width?: string | number;
  height?: string | number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("ds-skeleton", className)}
      style={{ width, height }}
    />
  );
}

export function LoadingIndicator({
  label = "Loading…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn("ds-loading-inline", className)}
      role="status"
      aria-live="polite"
    >
      <span className="ds-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function Tooltip({
  content,
  children,
  className,
}: {
  content: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className={cn("ds-tooltip-anchor", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <span role="tooltip" className="ds-tooltip">
          {content}
        </span>
      )}
    </span>
  );
}

export interface ToastItem {
  id: string;
  tone?: Tone;
  message: string;
}

export function Toast({
  toast,
  onDismiss,
  durationMs = 4500,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
  durationMs?: number;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), durationMs);
    return () => window.clearTimeout(timer);
  }, [toast.id, durationMs, onDismiss]);

  return (
    <div
      className={cn("ds-toast", `ds-tone-${toast.tone ?? "neutral"}`)}
      role={toast.tone === "danger" ? "alert" : "status"}
    >
      <span className="ds-toast-msg">{toast.message}</span>
      <button
        type="button"
        className="ds-toast-close"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function ToastRegion({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;
  return (
    <div
      className="ds-toast-region"
      aria-live="polite"
      aria-label="Notifications"
    >
      {toasts.map((item) => (
        <Toast key={item.id} toast={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

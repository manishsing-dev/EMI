import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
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

const STATUS_TONE_MAP: Record<string, Tone> = {
  active: "info",
  "on track": "info",
  "coming up": "info",
  "due in 7 days": "info",
  qr_generated: "info",
  available: "success",
  completed: "success",
  paid: "success",
  verified: "success",
  device_enrolled: "success",
  unlocked: "success",
  released: "success",
  approved: "success",
  recovered: "success",
  "due today": "warning",
  partial: "warning",
  hold: "warning",
  "review hold": "warning",
  pending: "warning",
  pending_scan: "warning",
  failed_or_skipped_with_reason: "warning",
  overdue: "danger",
  "date passed": "danger",
  disputed: "danger",
  restricted: "danger",
  locked: "danger",
  suspended: "danger",
  lost: "danger",
  stolen: "danger",
  rejected: "danger",
  failed: "danger",
};

function ToneIcon({ tone, size = 12 }: { tone: Tone; size?: number }) {
  if (tone === "success") return <CheckCircle2 size={size} aria-hidden="true" />;
  if (tone === "warning") return <AlertTriangle size={size} aria-hidden="true" />;
  if (tone === "danger") return <AlertCircle size={size} aria-hidden="true" />;
  if (tone === "info") return <Info size={size} aria-hidden="true" />;
  return null;
}

export function StatusBadge({
  status,
  label,
  tone,
  dot = false,
  className,
}: {
  status: string;
  label?: string;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}) {
  const key = status.trim().toLowerCase();
  const resolvedTone: Tone = tone ?? STATUS_TONE_MAP[key] ?? "neutral";
  const showIcon = !dot && resolvedTone !== "neutral";

  return (
    <Badge
      tone={resolvedTone}
      dot={dot}
      icon={showIcon ? <ToneIcon tone={resolvedTone} size={12} /> : undefined}
      className={className}
    >
      {label ?? status}
    </Badge>
  );
}

export function AlertBanner({
  tone = "info",
  title,
  actions,
  onDismiss,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  actions?: ReactNode;
  onDismiss?: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("ds-alert", `ds-tone-${tone}`, className)}
    >
      <span className="ds-alert-icon" aria-hidden="true">
        <ToneIcon tone={tone === "neutral" ? "info" : tone} size={16} />
      </span>
      <div className="ds-alert-body">
        {title && <strong>{title}</strong>}
        <div>{children}</div>
        {actions && <div className="ds-alert-actions">{actions}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          className="ds-toast-close"
          aria-label="Dismiss alert"
          onClick={onDismiss}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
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
    <div role="status" className={cn("ds-state-box", className)}>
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
  circle = false,
  className,
}: {
  width?: string | number;
  height?: string | number;
  circle?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("ds-skeleton", circle && "ds-skeleton-circle", className)}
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
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <span
      className={cn("ds-tooltip-anchor", className)}
      aria-describedby={open ? tooltipId : undefined}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <span id={tooltipId} role="tooltip" className="ds-tooltip">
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
  const [paused, setPaused] = useState(false);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (paused || durationMs <= 0) return;
    const timer = window.setTimeout(() => onDismissRef.current(toast.id), durationMs);
    return () => window.clearTimeout(timer);
  }, [toast.id, durationMs, paused]);

  const tone: Tone = toast.tone ?? "neutral";

  return (
    <div
      className={cn("ds-toast", `ds-tone-${tone}`)}
      role={tone === "danger" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {tone !== "neutral" && (
        <span className="ds-toast-icon" aria-hidden="true">
          <ToneIcon tone={tone} size={15} />
        </span>
      )}
      <span className="ds-toast-msg">{toast.message}</span>
      <button
        type="button"
        className="ds-toast-close"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
      >
        <X size={14} aria-hidden="true" />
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
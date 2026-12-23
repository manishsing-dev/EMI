import { useEffect, useRef, type ReactNode } from "react";
import { MoreHorizontal, X } from "lucide-react";
import { cn } from "../utilities/format";
import { Button, IconButton } from "./Button";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  size?: "sm" | "md" | "lg";
  busy?: boolean;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  busy = false,
  footer,
  className,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      el.scrollTo(0, 0);
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-busy={busy || undefined}
      className={cn("ds-dialog", `ds-dialog-${size}`, className)}
      onCancel={(e) => {
        if (busy) {
          e.preventDefault();
          return;
        }
        onClose();
      }}
      onClick={(e) => {
        if (!busy && e.target === ref.current) onClose();
      }}
    >
      <div className="ds-dialog-header">
        <div className="ds-dialog-title-group">
          <h2 className="ds-section-title">{title}</h2>
          {subtitle && <p className="ds-caption">{subtitle}</p>}
        </div>
        <IconButton label="Close" disabled={busy} variant="outline" size="sm" onClick={onClose}>
          <X size={16} />
        </IconButton>
      </div>
      <div className="ds-dialog-body">{children}</div>
      {footer && <div className="ds-dialog-footer">{footer}</div>}
    </dialog>
  );
}

export function ConfirmationDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      busy={busy}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            loading={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="ds-body">{description}</p>
    </Dialog>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  side = "right",
  footer,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  side?: "left" | "right";
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="ds-overlay-root" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Panel"}>
      <button
        type="button"
        className="ds-backdrop"
        aria-label="Close panel"
        onClick={onClose}
      />
      <div className={cn("ds-drawer", side === "left" ? "ds-drawer-left" : "ds-drawer-right", className)}>
        <div className="ds-dialog-header">
          <div className="ds-dialog-title-group">
            <h2 className="ds-section-title">{title}</h2>
            {subtitle && <p className="ds-caption">{subtitle}</p>}
          </div>
          <IconButton label="Close" variant="outline" size="sm" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </div>
        <div className="ds-drawer-body">{children}</div>
        {footer && <div className="ds-dialog-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function BottomSheet({
  open,
  onClose,
  title,
  children,
  footer,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="ds-overlay-root" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Sheet"}>
      <button
        type="button"
        className="ds-backdrop"
        aria-label="Close sheet"
        onClick={onClose}
      />
      <div className={cn("ds-bottom-sheet", className)}>
        <div className="ds-sheet-handle" aria-hidden="true" />
        <div className="ds-dialog-header">
          <h2 className="ds-section-title">{title}</h2>
          <IconButton label="Close" variant="outline" size="sm" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </div>
        <div className="ds-drawer-body">{children}</div>
        {footer && <div className="ds-dialog-footer">{footer}</div>}
      </div>
    </div>
  );
}

export interface MenuAction {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
}

export function DropdownMenu({
  label,
  trigger,
  items,
  align = "right",
  className,
}: {
  label: string;
  trigger?: ReactNode;
  items: MenuAction[];
  align?: "left" | "right";
  className?: string;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={detailsRef}
      className={cn("ds-menu", align === "left" && "ds-menu-left", className)}
    >
      <summary className="ds-menu-trigger" aria-label={label}>
        {trigger ?? label}
      </summary>
      <div className="ds-menu-popover" role="menu">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            className={cn("ds-menu-item", item.danger && "is-danger")}
            onClick={() => {
              if (detailsRef.current) detailsRef.current.open = false;
              item.onSelect();
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </details>
  );
}

export function ActionMenu({
  label = "Row actions",
  items,
}: {
  label?: string;
  items: MenuAction[];
}) {
  return (
    <DropdownMenu
      label={label}
      trigger={<MoreHorizontal size={16} aria-hidden="true" />}
      items={items}
    />
  );
}

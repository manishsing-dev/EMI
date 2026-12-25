import { useEffect, useId, useRef, type ReactNode } from "react";
import { MoreHorizontal, X } from "lucide-react";
import { cn } from "../utilities/format";
import { Button, IconButton } from "./Button";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled):not([type='hidden'])",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [locked]);
}

function useModalFocus(
  open: boolean,
  onClose: () => void,
  panelRef: { current: HTMLElement | null },
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open || !panelRef.current) return;
    const panel = panelRef.current;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const getFocusable = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter(
        (element) =>
          !element.closest("[hidden], [aria-hidden='true']") &&
          element.getClientRects().length > 0,
      );

    (getFocusable()[0] ?? panel).focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (active === last || !panel.contains(active))
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open, panelRef]);
}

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
  const pointerDownOnBackdrop = useRef(false);
  const titleId = useId();

  useBodyScrollLock(open);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      el.scrollTo(0, 0);
    } else if (!open && el.open) {
      el.close();
    }
    return () => {
      if (el.open) el.close();
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-busy={busy || undefined}
      aria-labelledby={titleId}
      className={cn("ds-dialog", `ds-dialog-${size}`, className)}
      onCancel={(e) => {
        if (busy) {
          e.preventDefault();
          return;
        }
        onClose();
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdrop.current = e.target === ref.current;
      }}
      onClick={(e) => {
        if (!busy && pointerDownOnBackdrop.current && e.target === ref.current) {
          onClose();
        }
        pointerDownOnBackdrop.current = false;
      }}
    >
      <div className="ds-dialog-header">
        <div className="ds-dialog-title-group">
          <h2 id={titleId} className="ds-section-title">
            {title}
          </h2>
          {subtitle && <p className="ds-caption">{subtitle}</p>}
        </div>
        <IconButton
          label="Close"
          disabled={busy}
          variant="outline"
          size="sm"
          onClick={onClose}
        >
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
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(open, onClose, panelRef);

  if (!open) return null;

  return (
    <div
      className="ds-overlay-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="ds-backdrop"
        aria-label="Close panel"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          "ds-drawer",
          side === "left" ? "ds-drawer-left" : "ds-drawer-right",
          className,
        )}
      >
        <div className="ds-dialog-header">
          <div className="ds-dialog-title-group">
            <h2 id={titleId} className="ds-section-title">
              {title}
            </h2>
            {subtitle && <p className="ds-caption">{subtitle}</p>}
          </div>
          <IconButton
            label="Close"
            variant="outline"
            size="sm"
            onClick={onClose}
          >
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
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(open, onClose, panelRef);

  if (!open) return null;

  return (
    <div
      className="ds-overlay-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="ds-backdrop"
        aria-label="Close sheet"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn("ds-bottom-sheet", className)}
      >
        <div className="ds-sheet-handle" aria-hidden="true" />
        <div className="ds-dialog-header">
          <h2 id={titleId} className="ds-section-title">
            {title}
          </h2>
          <IconButton
            label="Close"
            variant="outline"
            size="sm"
            onClick={onClose}
          >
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
  const summaryRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const details = detailsRef.current;
    if (!details) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (details.open && !details.contains(event.target as Node)) {
        details.open = false;
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (details.open && event.key === "Escape") {
        event.preventDefault();
        details.open = false;
        summaryRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <details
      ref={detailsRef}
      className={cn("ds-menu", align === "left" && "ds-menu-left", className)}
    >
      <summary
        ref={summaryRef}
        className="ds-menu-trigger"
        aria-label={label}
        aria-haspopup="menu"
      >
        {trigger ?? label}
      </summary>
      <div className="ds-menu-popover" role="menu" aria-label={label}>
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
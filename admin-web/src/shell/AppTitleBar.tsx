import { CalendarDays, Plus } from "lucide-react";
import type { ReactNode } from "react";
import type { Connection } from "../shared/lib/realtime";
import { formatDisplayName, pages } from "./constants";

interface AppTitleBarProps {
  page: number;
  userName: string;
  hasWatch: boolean;
  connection: Connection;
  syncError: boolean;
  today: string;
  owner: boolean;
  clerk: boolean;
  action: string;
  onLaunch: () => void;
  directoryView?: ReactNode;
  directoryCount?: number;
  directoryCountLabel?: string;
}

export function AppTitleBar({
  page,
  userName,
  hasWatch,
  connection,
  syncError,
  today,
  owner,
  clerk,
  action,
  onLaunch,
  directoryView,
  directoryCount,
  directoryCountLabel,
}: AppTitleBarProps) {
  const firstName = formatDisplayName(userName).split(/\s+/)[0];
  const heading =
    page === 0
      ? `Welcome back, ${firstName}`
      : page === 17
        ? "Platform Super Admin"
        : pages[page];

  const formattedDate = new Date(today + "T12:00:00").toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className={`row title${directoryView ? " directory-page-title" : ""}`}>
      <div className="title-heading-block">
        {directoryView ? <div className="directory-heading-line">
          <h1 id="workspace-title">{heading}</h1>
          <span className="directory-count-pill ds-numeric" aria-label={directoryCountLabel}>{directoryCount}</span>
        </div> : <h1 id="workspace-title">{heading}</h1>}
        <div className="title-meta-row">
          {hasWatch && (
            <small
              className="sync-state"
              role="status"
              data-live={connection === "Live" && !syncError}
            >
              {syncError ? "Refresh failed · Retrying" : connection}
            </small>
          )}
          {hasWatch && (
            <span className="title-meta-sep" aria-hidden="true">
              ·
            </span>
          )}
          <small className="title-date">
            <CalendarDays size={13} aria-hidden="true" />
            {formattedDate}
          </small>
        </div>
      </div>
      {directoryView && <div className="directory-title-view">{directoryView}</div>}
      {page < 5 && (owner || page === 4 || (clerk && page === 2)) && (
        <button type="button" className={page === 0 || page === 1 || page === 3 || page === 4 ? "primary list-primary-action" : "primary"} data-tour="primary-action" onClick={onLaunch}>
          <Plus aria-hidden="true" />
          {action === "Add customer" ? "Add Device User" : action}
        </button>
      )}
    </div>
  );
}

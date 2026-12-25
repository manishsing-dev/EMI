import { CalendarDays, Plus } from "lucide-react";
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
}: AppTitleBarProps) {
  const firstName = formatDisplayName(userName).split(/\s+/)[0];
  const heading =
    page === 0
      ? `Welcome back, ${firstName}`
      : page === 3
        ? "Allocations"
        : page === 17
          ? "Platform Super Admin"
          : pages[page];

  const formattedDate = new Date(today + "T12:00:00").toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  if (page === 1) {
    return owner ? (
      <div className="row title title-compact">
        <button type="button" className="primary" data-tour="primary-action" onClick={onLaunch}>
          <Plus aria-hidden="true" />
          {action}
        </button>
      </div>
    ) : null;
  }

  return (
    <div className="row title">
      <div className="title-heading-block">
        <h1>{heading}</h1>
        {page === 0 && (
          <p className="dashboard-subtitle">Today&apos;s payments, dues, and phone sales at a glance.</p>
        )}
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
      {page < 5 && (owner || page === 4 || (clerk && page === 2)) && (
        <button type="button" className="primary" data-tour="primary-action" onClick={onLaunch}>
          <Plus aria-hidden="true" />
          {action}
        </button>
      )}
    </div>
  );
}

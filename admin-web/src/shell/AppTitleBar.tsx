import { CalendarDays, Plus } from "lucide-react";
import type { Connection } from "../shared/lib/realtime";
import { pages } from "./constants";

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
  return (
    <div className="row title">
      <div>
        <h1>
          {page === 0
            ? `Welcome back, ${userName.split(/\s+/)[0]}`
            : page === 3
              ? "Allocating Assets & Gift Release"
              : pages[page]}
        </h1>
        {page === 0 && (
          <p className="dashboard-subtitle">Your portfolio overview for today.</p>
        )}
        {hasWatch && (
          <small
            className="sync-state"
            role="status"
            data-live={connection === "Live" && !syncError}
          >
            {syncError ? "Refresh failed · Retrying" : connection}
          </small>
        )}
        <small>
          <CalendarDays />
          {new Date(today + "T12:00:00").toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </small>
      </div>
      {page < 5 && (owner || page === 4 || (clerk && page === 2)) && (
        <button className="primary" data-tour="primary-action" onClick={onLaunch}>
          <Plus />
          {action}
        </button>
      )}
    </div>
  );
}

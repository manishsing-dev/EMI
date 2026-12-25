import type { KeyboardEvent } from "react";

export function handleAppKeyDown(
  e: KeyboardEvent<HTMLDivElement>,
  menu: boolean,
  closeMenu: () => void,
) {
  if (e.key === "Escape" && menu) closeMenu();
  if (
    e.defaultPrevented ||
    !(e.target instanceof HTMLButtonElement) ||
    e.target.getAttribute("role") !== "tab"
  ) {
    return;
  }
  const tabGroup = e.target.closest('[role="tablist"], nav[aria-label]');
  if (!tabGroup) return;
  const tabs = Array.from(tabGroup.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const index = tabs.indexOf(e.target);
  let nextIndex: number | undefined;
  if (e.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
  if (e.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
  if (e.key === "Home") nextIndex = 0;
  if (e.key === "End") nextIndex = tabs.length - 1;
  if (nextIndex !== undefined) {
    e.preventDefault();
    tabs[nextIndex]?.click();
    tabs[nextIndex]?.focus();
  }
}

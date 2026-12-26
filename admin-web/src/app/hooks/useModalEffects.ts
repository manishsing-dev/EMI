import { configuredBackendOrigin } from "../../shared/lib/backend-config";
import { useEffect, useRef } from "react";
import { writeInventoryIntegrationSetting } from "../../shared/lib/sale-utils";
import type { Row, Workspace } from "../../shared/types/model";

type SaleTab =
  | "overview"
  | "payments"
  | "device"
  | "enrollment"
  | "guarantors"
  | "customer"
  | "documents"
  | "actions"
  | "activity";

interface ModalEffectsOptions {
  modal: string;
  id: string;
  owner: boolean;
  workspace: Workspace;
  loans: Row[];
  fail: (msg: string) => void;
  pick: (loanId: string) => void;
  show: (nextModal: string) => void;
  setSaleTab: (tab: SaleTab) => void;
  setPaymentsView: (view: "schedule" | "history") => void;
  setCustomerCode: (v: string) => void;
  setPortalLink: (v: string) => void;
  setLinkNotice: (v: string) => void;
  setIssuedToken: (v: string) => void;
  setShopProv: (v: { apkDownloadUrl: string; apkSha256: string; apiBaseUrl: string }) => void;
  setInventoryIntegrationEnabled: (enabled: boolean) => void;
}

export function useModalEffects({
  modal,
  id,
  owner,
  workspace,
  loans,
  fail,
  pick,
  show,
  setSaleTab,
  setPaymentsView,
  setCustomerCode,
  setPortalLink,
  setLinkNotice,
  setIssuedToken,
  setShopProv,
  setInventoryIntegrationEnabled,
}: ModalEffectsOptions) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setCustomerCode("");
    setPortalLink("");
    setLinkNotice("");
    if (modal !== "Agreement details") setIssuedToken("");
    if (modal === "Agreement details" && id) {
      const targetHash = `#/agreement/${encodeURIComponent(id)}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, "", targetHash);
      }
    }
  }, [modal, id, setCustomerCode, setPortalLink, setLinkNotice, setIssuedToken]);

  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
      if (modal === "Agreement details" && owner && workspace.compliance) {
        workspace.compliance.loadShop().then(
          (s) =>
            setShopProv({
              apkDownloadUrl: s.apkDownloadUrl || "",
              apkSha256: s.apkSha256 || "",
              apiBaseUrl:
                s.apiBaseUrl || configuredBackendOrigin(),
            }),
          () => {},
        );
      }
    } else {
      dialog.current?.close();
    }
    fail("");
  }, [modal, owner, workspace.compliance, setShopProv, fail]);

  useEffect(() => {
    if (!owner || !workspace.dataManagement) return;
    let active = true;
    workspace.dataManagement.summary().then(
      (s) => {
        if (!active) return;
        setInventoryIntegrationEnabled(s.inventory_integration_enabled);
        writeInventoryIntegrationSetting(s.inventory_integration_enabled);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [owner, workspace.dataManagement, setInventoryIntegrationEnabled]);

  // Support direct deep links (?sale=<id>&tab=<tab> or /sales/:saleId) on mount
  useEffect(() => {
    try {
      const pathMatch = location.pathname.match(/\/sales\/([^/]+)/);
      const params = new URLSearchParams(location.search);
      const deepSale = pathMatch?.[1] || params.get("sale");
      const deepTab = params.get("tab");
      if (deepSale && loans.some((l) => l.id === deepSale)) {
        pick(deepSale);
        if (deepTab === "schedule") {
          setSaleTab("payments");
          setPaymentsView("schedule");
        } else if (
          deepTab &&
          ["overview", "payments", "device", "enrollment", "guarantors", "customer", "documents", "actions", "activity"].includes(deepTab)
        ) {
          setSaleTab(deepTab as SaleTab);
        }
        show("Agreement details");
      }
    } catch {
      // ignore invalid URL
    }
  }, []);

  return dialog;
}

import type { FormEvent } from "react";
import { enrollmentReference } from "../../modules/devices/pages/enrollment-scan";
import type { RegistrationPrefill } from "../../modules/devices/pages/new-sale-wizard";
import { parseHundredths } from "../../shared/lib/money-input";
import type { Row, Workspace, derive } from "../../shared/types/model";

type Data = ReturnType<typeof derive>;

interface ModalSubmitOptions {
  modal: string;
  id: string;
  receipt: string;
  branch: string;
  busy: boolean;
  current: Row | undefined;
  entry: Row | undefined;
  workspace: Workspace;
  setBusy: (v: boolean) => void;
  fail: (msg: string) => void;
  refresh: (next: Data) => void;
  setStale: (v: boolean) => void;
  show: (nextModal: string) => void;
  setReceipt: (v: string) => void;
  setRegistrationPrefill: (prefill: RegistrationPrefill | undefined) => void;
}

export function useModalSubmit({
  modal,
  id,
  receipt,
  branch,
  busy,
  current,
  entry,
  workspace,
  setBusy,
  fail,
  refresh,
  setStale,
  show,
  setReceipt,
  setRegistrationPrefill,
}: ModalSubmitOptions) {
  const { shop, execute, snapshot } = workspace;

  return async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    setBusy(true);
    fail("");
    try {
      if (modal === "Open Android registration" && workspace.lookupEnrollment) {
        const reference = enrollmentReference(f.registration);
        if (!reference) {
          fail("Enter a valid EMIGuard registration reference.");
          return;
        }
        const registration = await workspace.lookupEnrollment(reference);
        if (!registration) {
          fail("Registration not found in the selected shop.");
          return;
        }
        const latest = await snapshot();
        const device = latest.devices.find((item) => item.id === registration.device);
        if (branch && device?.branch !== branch) {
          fail("Select the registered device’s branch or All branches and try again.");
          return;
        }
        if (
          !device ||
          device.sold ||
          latest.loans.some((l) => l.device === device.id && !l.return_closed_at) ||
          !latest.customers.some((c) => c.id === registration.customer)
        ) {
          fail("This registration is no longer available for a new sale.");
          return;
        }
        refresh(latest);
        setRegistrationPrefill({
          customerId: registration.customer,
          deviceId: registration.device,
          reference,
        });
        show("New sale");
        return;
      }
      let next = "";
      if (modal === "Add customer") {
        if (workspace.retail?.upsertCustomerProfile) {
          await workspace.retail.upsertCustomerProfile({
            name: f.name.trim(),
            phone: f.phone.trim(),
            altPhone: f.altPhone?.trim() || undefined,
            email: f.email?.trim() || undefined,
            occupation: f.occupation?.trim() || undefined,
            address: f.address?.trim() || undefined,
            notes: f.notes?.trim() || undefined,
          });
        } else {
          await execute("customer", [shop, f.name.trim(), f.phone]);
        }
      }
      if (modal === "Remove customer access" && workspace.unlinkCustomer)
        await workspace.unlinkCustomer(id);
      if (modal === "Link customer account" && workspace.linkCustomer)
        await workspace.linkCustomer(id, f.email.trim());
      if (modal === "Add device") {
        const imei1 = String(f.imei1 || "").trim();
        const imei2 = String(f.imei2 || "").trim();
        if (workspace.retail?.upsertDeviceMaster) {
          await workspace.retail.upsertDeviceMaster({
            brand: String(f.brand || "").trim(),
            model: f.model.trim(),
            serial: f.serial.trim().toUpperCase(),
            imei1: imei1 || undefined,
            imei2: imei2 || undefined,
            branch: f.branch,
            ramGb: f.ramGb ? Number(f.ramGb) : null,
            storageGb: f.storageGb ? Number(f.storageGb) : null,
            color: String(f.color || "").trim() || undefined,
            warrantyUntil: f.warrantyUntil || null,
            condition: (f.condition as "new" | "open_box" | "refurbished" | "used") || "new",
            purchasePrice: f.purchasePrice ? parseHundredths(f.purchasePrice) : null,
            downPayment: f.downPayment ? parseHundredths(f.downPayment) : null,
          });
        } else if (workspace.compliance && (f.brand || imei1 || imei2 || f.purchasePrice || f.downPayment)) {
          await workspace.compliance.registerDevice({
            brand: String(f.brand || "").trim(),
            model: f.model.trim(),
            serial: f.serial.trim().toUpperCase(),
            imei1,
            imei2,
            branch: f.branch,
            purchasePrice: f.purchasePrice ? parseHundredths(f.purchasePrice) : null,
            downPayment: f.downPayment ? parseHundredths(f.downPayment) : null,
          });
        } else {
          await execute("device", [
            shop,
            f.model.trim(),
            f.serial.trim().toUpperCase(),
            f.branch,
          ]);
        }
      }
      if (modal === "Record payment") {
        if (!current || current.onHold) {
          fail("Collection is paused while a dispute is open.");
          return;
        }
        const paymentMode =
          f.paymentMode === "upi" || f.paymentMode === "bank_transfer"
            ? f.paymentMode
            : "cash";
        if (current.sale_type === "cash" && workspace.retail?.postSalePayment) {
          const postedId = await workspace.retail.postSalePayment({
            saleId: id,
            amount: parseHundredths(f.amount),
            ref: f.ref.trim().toUpperCase(),
            mode: paymentMode,
          });
          setReceipt(postedId);
        } else if (workspace.compliance && paymentMode !== "cash") {
          const postedId = await workspace.compliance.postPayment(
            id,
            parseHundredths(f.amount),
            f.ref.trim().toUpperCase(),
            paymentMode,
          );
          setReceipt(postedId);
        } else {
          const [r] = await execute("payment", [
            shop,
            id,
            parseHundredths(f.amount),
            f.ref.trim().toUpperCase(),
          ]);
          setReceipt(r.id);
        }
        next = "Cash receipt";
      }
      if (modal === "Signed handover" && current && workspace.compliance) {
        await workspace.compliance.recordHandover({
          loan: current.id,
          boxSealed: true,
          imeiMatched: true,
          kfsExplained: true,
          dpcDisclosed: true,
          signerName: f.signer.trim(),
        });
        next = "Agreement details";
      }
      if (modal === "Record device return" && current && workspace.compliance) {
        await workspace.compliance.recordReturn(current.device, f.reason.trim());
        next = "Agreement details";
      }
      if (modal === "Reverse payment" && entry) {
        await execute("reverse", [
          shop,
          id,
          -entry.amount,
          "REV-" + entry.id,
          entry.id,
          f.reason,
        ]);
        next = "Agreement details";
      }
      if (modal === "Open dispute") {
        await execute("dispute", [shop, id, f.reason]);
        next = "Agreement details";
      }
      if (modal === "Resolve dispute") {
        await execute("resolve", [f.reason, receipt]);
        next = "Agreement details";
      }
      try {
        refresh(await snapshot());
      } catch {
        setStale(true);
        return;
      }
      show(next);
    } catch (err: any) {
      fail(
        modal === "Open Android registration"
          ? "Could not load the registration. Check your connection and shop access."
          : err.code === "EM001"
            ? "Collection is paused while a dispute is open. Refresh to see the current agreement status."
            : err.code === "23505"
              ? "Duplicate phone, serial, assignment or payment reference."
              : err.message?.startsWith("Enter the")
                ? err.message
                : "Check the amounts, terms and required fields. The request could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  };
}

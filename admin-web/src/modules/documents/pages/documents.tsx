import { useEffect, useState } from "react";
import type { Row, Workspace } from "../../../shared/types/model";
import { money } from "../../../shared/components/charts";
import { buildPdfBlob, downloadBlob, sha256Hex } from "../../../shared/lib/pdf";

type Documents = NonNullable<Workspace["documents"]>;

const DOC_TYPES = [
  ["id_proof", "ID Proof"],
  ["address_proof", "Address Proof"],
  ["customer_photo", "Customer Photo"],
  ["signed_consent", "Signed Consent"],
  ["other", "Other"],
] as const;

export function KycFiles({
  customer,
  api,
}: {
  customer: string;
  api: Documents;
}) {
  const [names, setNames] = useState<string[]>([]);
  const [meta, setMeta] = useState<Row[]>([]);
  const [docType, setDocType] = useState<string>("id_proof");
  const [reviewNote, setReviewNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const files = await api.list(customer);
    setNames(files);
    if (api.listKycMeta) {
      setMeta(await api.listKycMeta(customer));
    }
  }

  useEffect(() => {
    let active = true;
    refresh().catch(() => {
      if (active) setMessage("Unable to load private files.");
    });
    return () => {
      active = false;
    };
  }, [api, customer]);

  return (
    <>
      <p>
        Upload only documents authorized for this customer. PDF, JPG and PNG up
        to 5 MB. SHA-256 checksums and reviews are audit logged.
      </p>
      <label>
        Document category
        <select value={docType} onChange={(e) => setDocType(e.target.value)}>
          {DOC_TYPES.map(([val, label]) => (
            <option key={val} value={val}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="ds-file-field">
        <span>Private document</span>
        <input
          className="ds-file-input"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          disabled={busy}
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            setBusy(true);
            setMessage("");
            try {
              await api.upload(customer, file, docType);
              await refresh();
              setMessage("Document uploaded with SHA-256 audit metadata.");
            } catch {
              setMessage(
                "Upload failed. Check access, format and the 5 MB limit.",
              );
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {api.reviewKyc && meta.some((row) => row.status === "pending") && (
        <label>
          Reviewer note (optional)
          <input
            type="text"
            maxLength={200}
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Reason for verifying or rejecting document"
          />
        </label>
      )}
      {meta.length > 0 && (
        <ul className="financing-log">
          {meta.map((row) => {
            const fileName = String(row.object_path).split("/").pop() || row.id;
            return (
              <li key={row.id}>
                <strong>
                  {row.doc_type} · {row.status}
                </strong>
                <small>
                  {fileName} · {Math.round(Number(row.size_bytes) / 1024)} KB
                  {row.sha256_hex ? ` · SHA-256 ${String(row.sha256_hex).slice(0, 12)}…` : ""}
                </small>
                <div className="financing-hero-actions">
                  <button
                    type="button"
                    className="outline"
                    onClick={async () => {
                      try {
                        downloadBlob(await api.download(customer, fileName), fileName);
                      } catch {
                        setMessage("Unable to download this file.");
                      }
                    }}
                  >
                    Download
                  </button>
                  {api.reviewKyc && row.status === "pending" && (
                    <>
                      <button
                        type="button"
                        className="outline"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await api.reviewKyc!(row.id, "verified", reviewNote.trim() || "Verified by owner");
                            setReviewNote("");
                            await refresh();
                          } catch {
                            setMessage("Unable to update KYC status.");
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        className="outline"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await api.reviewKyc!(row.id, "rejected", reviewNote.trim() || "Rejected; upload clearer copy");
                            setReviewNote("");
                            await refresh();
                          } catch {
                            setMessage("Unable to update KYC status.");
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {meta.length === 0 &&
        names.map((name) => (
          <button
            type="button"
            className="outline"
            key={name}
            onClick={async () => {
              try {
                downloadBlob(await api.download(customer, name), name);
              } catch {
                setMessage("Unable to download this file.");
              }
            }}
          >
            Download {name}
          </button>
        ))}
      <p role="status">{message}</p>
    </>
  );
}

export function FinancialCopy({
  api,
  kind,
  source,
}: {
  api: Documents;
  kind: string;
  source: string;
}) {
  const [error, setError] = useState("");
  const [record, setRecord] =
    useState<Awaited<ReturnType<Documents["financial"]>>>();

  async function downloadPdf() {
    if (!record) return;
    const hash =
      record.sha256_hex || (await sha256Hex(JSON.stringify(record.payload)));
    const p = record.payload;
    const lines: string[] = [
      `Document ID: ${record.id}`,
      `Issued At: ${new Date(record.issued_at).toISOString()}`,
      `Shop / Lender: ${p.shop_name}`,
      `SHA-256 Digest: ${hash}`,
      "",
    ];
    if (p.gro && (p.gro.name || p.gro.email || p.gro.phone)) {
      lines.push(
        `Grievance Redressal Officer (GRO): ${p.gro.name || "N/A"} | ${p.gro.phone || "N/A"} | ${p.gro.email || "N/A"}`,
        "",
      );
    }
    if (p.agreement) {
      const ids = p.device_identifiers;
      lines.push(
        `KEY FACTS STATEMENT & EMI AGREEMENT (${p.kfs_version || p.terms_version})`,
        `Agreement ID: ${source}`,
        `Borrower (typed acceptance): ${p.agreement.signer}`,
        `Device: ${ids?.brand ? ids.brand + " " : ""}${p.device}`,
        `Identifiers (masked): Serial ****${ids?.serial_tail || "----"} | IMEI-1 ****${ids?.imei1_tail || "----"} | IMEI-2 ****${ids?.imei2_tail || "----"}`,
        `Sale Price: ${money(p.agreement.price)} | Down Payment: ${money(p.agreement.deposit)} | Financed Fees: ${money(p.agreement.fee)}`,
        `Interest: ${p.agreement.bps / 100}% annual (${p.agreement.method})`,
        `Allocation: ${p.allocation} | Late Fees: ${p.late_fees}`,
        "",
        "RBI-2026 DEVICE RESTRICTION TIMELINE:",
        "- 0-29 DPD: Reminders only (no restrictions).",
        "- 30-59 DPD: Partial restriction after formal default notice; calls/SMS/emergency enabled.",
        "- 60+ DPD: Full compliant Lock Task restriction after 7-day advance notice.",
        "- Unlock SLA: Within 1 hour of payment or open dispute (INR 250/hr compensation thereafter, capped at principal).",
        "- Emergency access: 112, 100, 108 and incoming calls/SMS remain always available.",
        "- Privacy guarantee: Zero access to contacts, photos, SMS, or call logs. Optional recovery location is disabled by default and requires explicit customer opt-in.",
        "- Release: Permanent Device Owner release upon zero remaining balance.",
        "",
        "INSTALLMENT SCHEDULE:",
        ...p.schedule.map(
          (item: { date: string; paise: number }, idx: number) =>
            `${idx + 1}. ${item.date} - ${money(item.paise)}`,
        ),
      );
    } else {
      lines.push(
        `${record.kind === "receipt" ? "PAYMENT RECEIPT" : "REVERSAL RECEIPT"}`,
        `Customer: ${p.customer}`,
        `Reference: ${p.entry.ref}`,
        `Payment Mode: ${p.payment_mode || p.entry.payment_mode || "cash"}`,
        `Amount: ${money(p.entry.amount)}`,
        `Agreement: ${p.entry.loan}`,
      );
      if (p.entry.undo) {
        lines.push(`Reverses: ${p.entry.undo} | Reason: ${p.entry.reason}`);
      }
    }
    const title =
      record.kind === "agreement"
        ? "EMIGuard Key Facts Statement and Agreement"
        : record.kind === "receipt"
          ? "EMIGuard Payment Receipt"
          : "EMIGuard Reversal Receipt";
    downloadBlob(buildPdfBlob(title, lines), `${kind}-${record.id}.pdf`);
  }

  return (
    <>
      <button
        className="outline"
        type="button"
        onClick={async () => {
          try {
            const loaded = await api.financial(kind, source);
            if (!loaded) {
              setError("No issued record exists for this transaction.");
              return;
            }
            setError("");
            setRecord(loaded);
          } catch {
            setError("Unable to download the issued record.");
          }
        }}
      >
        View issued record
      </button>
      {error && <p role="alert">{error}</p>}
      {record && (
        <section aria-label="Issued financial record">
          <h3>
            {record.kind === "agreement"
              ? "KFS & EMI agreement"
              : record.kind === "receipt"
                ? "Payment receipt"
                : "Reversal receipt"}
          </h3>
          <p>{record.payload.shop_name}</p>
          <p>
            Document {record.id} · {new Date(record.issued_at).toLocaleString()}
          </p>
          {record.sha256_hex && (
            <small>SHA-256: {record.sha256_hex}</small>
          )}
          {record.payload.agreement ? (
            <>
              <p>
                {record.payload.device} · Agreement {source}
              </p>
              <p>
                Accepted by {record.payload.agreement.signer} via typed name.
                Terms {record.payload.kfs_version || record.payload.terms_version}.
              </p>
              <p>
                Price {money(record.payload.agreement.price)} · Deposit{" "}
                {money(record.payload.agreement.deposit)} · Fees{" "}
                {money(record.payload.agreement.fee)}
              </p>
              <p>
                {record.payload.agreement.bps / 100}% annual rate ·{" "}
                {record.payload.agreement.method}
              </p>
              <p>
                {record.payload.allocation}. Late fees{" "}
                {record.payload.late_fees}.
              </p>
              {record.payload.gro && (record.payload.gro.name || record.payload.gro.email) && (
                <p>
                  GRO: {record.payload.gro.name} · {record.payload.gro.phone} · {record.payload.gro.email}
                </p>
              )}
              <ol>
                {record.payload.schedule.map(
                  (item: { date: string; paise: number }) => (
                    <li key={item.date}>
                      {item.date} · {money(item.paise)}
                    </li>
                  ),
                )}
              </ol>
            </>
          ) : (
            <>
              <p>
                {record.payload.customer} · {record.payload.entry.ref} ·{" "}
                {record.payload.payment_mode || record.payload.entry.payment_mode || "cash"}
              </p>
              <p>
                {money(record.payload.entry.amount)} · Agreement{" "}
                {record.payload.entry.loan}
              </p>
              {record.payload.entry.undo && (
                <p>
                  Reverses {record.payload.entry.undo} ·{" "}
                  {record.payload.entry.reason}
                </p>
              )}
            </>
          )}
          <div className="financing-hero-actions">
            <button
              type="button"
              className="primary"
              onClick={() => void downloadPdf()}
            >
              Download PDF
            </button>
            <button
              type="button"
              className="outline"
              onClick={() => window.print()}
            >
              Print
            </button>
            <button
              type="button"
              className="outline"
              onClick={() =>
                downloadBlob(
                  new Blob([JSON.stringify(record, null, 2)], {
                    type: "application/json",
                  }),
                  kind + "-" + record.id + ".json",
                )
              }
            >
              Download JSON
            </button>
          </div>
        </section>
      )}
    </>
  );
}

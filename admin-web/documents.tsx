import { useEffect, useState } from "react";
import type { Workspace } from "./model";
import { money } from "./charts";

type Documents = NonNullable<Workspace["documents"]>;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function KycFiles({
  customer,
  api,
}: {
  customer: string;
  api: Documents;
}) {
  const [names, setNames] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api.list(customer).then(
      (files) => {
        if (active) setNames(files);
      },
      () => {
        if (active) setMessage("Unable to load private files.");
      },
    );
    return () => {
      active = false;
    };
  }, [api, customer]);
  return (
    <>
      <p>
        Upload only documents authorized for this customer. PDF, JPG and PNG up
        to 5 MB.
      </p>
      <label>
        Private document
        <input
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
              await api.upload(customer, file);
              setNames(await api.list(customer));
              setMessage("Document uploaded.");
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
      {names.map((name) => (
        <button
          type="button"
          className="outline"
          key={name}
          onClick={async () => {
            try {
              download(await api.download(customer, name), name);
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
  return (
    <>
      <button
        className="outline"
        type="button"
        onClick={async () => {
          try {
            const record = await api.financial(kind, source);
            if (!record) {
              setError("No issued record exists for this transaction.");
              return;
            }
            setError("");
            setRecord(record);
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
              ? "EMI agreement"
              : record.kind === "receipt"
                ? "Cash receipt"
                : "Reversal receipt"}
          </h3>
          <p>{record.payload.shop_name}</p>
          <p>
            Document {record.id} · {new Date(record.issued_at).toLocaleString()}
          </p>
          {record.payload.agreement ? (
            <>
              <p>
                {record.payload.device} · Agreement {source}
              </p>
              <p>
                Accepted by {record.payload.agreement.signer} via typed name.
                Terms {record.payload.terms_version}.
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
                {record.payload.customer} · {record.payload.entry.ref}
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
          <button
            type="button"
            className="outline"
            onClick={() => window.print()}
          >
            Print or save PDF
          </button>
          <button
            type="button"
            className="outline"
            onClick={() =>
              download(
                new Blob([JSON.stringify(record, null, 2)], {
                  type: "application/json",
                }),
                kind + "-" + record.id + ".json",
              )
            }
          >
            Download record
          </button>
        </section>
      )}
    </>
  );
}

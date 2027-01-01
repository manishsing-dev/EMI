import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Palette, RefreshCw, Trash2, Upload } from "lucide-react";
import { AlertBanner, Button, LoadingIndicator } from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";
import { configuredBackendOrigin } from "../../../shared/lib/backend-config";

import { BRANDING_BUCKET as bucket, isCompanyLogoPath, isScopedBrandingPreview, parseCompanyBranding, type CompanyBrandingData as Branding } from "../lib/company-branding";
const formats: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

function defaultBrandingAccent() {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return "";
  context.fillStyle = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-brand-editor-default")
    .trim();
  return context.fillStyle;
}

type Props = {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
  canManage: boolean;
};

const brandClientKeys = new WeakMap<object, number>();
let brandClientSequence = 0;
export function CorporateBranding(props: Props) {
  // Changing company or management permission must discard any portion of a
  // previous organization's branding or unsaved form.
  let clientKey = brandClientKeys.get(props.client);
  if (clientKey === undefined) {
    clientKey = ++brandClientSequence;
    brandClientKeys.set(props.client, clientKey);
  }
  return <ScopedBranding key={JSON.stringify([clientKey, props.company, props.canManage])} {...props} />;
}

function ScopedBranding({client, company, canManage}: Props) {
  const [accentDraft, setAccentDraft] = useState<{request: object; value: string} | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const request = useMemo(() => ({client, company, canManage, revision}), [client, company, canManage, revision]);
  const [result, setResult] = useState<{request: typeof request; branding: Branding | null} | null>(null);
  const settled = result?.request === request;
  const branding = settled ? result.branding : null;
  const accentPreview = accentDraft?.request === request ? accentDraft.value : branding?.accent_color ?? defaultBrandingAccent();
  const [preview, setPreview] = useState<{request: typeof request; url: string | null} | null>(null);
  const logo = preview?.request === request ? preview.url : null;
  const logoFailed = preview?.request === request && logo === null && !!branding?.logo_path;
  const logoPending = !!branding?.logo_path && preview?.request !== request;

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    let expires: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      let values: Branding;
      try {
        const response = await client.rpc("corporate_company_branding", {p_company: company}).abortSignal(controller.signal);
        if (response.error) throw new Error("Unavailable");
        values = parseCompanyBranding(company, response.data);
        if (!current) return;
        setResult({request, branding: values});
      } catch {
        if (current) setResult({request, branding: null});
        return;
      }
      if (!values.logo_path) return;
      try {
        // Only exact, company-qualified logo paths are permitted by the parser.
        const signed = await client.storage.from(bucket).createSignedUrl(values.logo_path, 120);
        if (signed.error || !isScopedBrandingPreview(configuredBackendOrigin(), company, values.logo_path, signed.data?.signedUrl)) throw new Error("Preview unavailable");
        if (current) {
          setPreview({request, url: signed.data!.signedUrl});
          // Discard the local signed URL before its 120s lifetime ends.
          expires = setTimeout(() => {
            if (current) setPreview({request, url: null});
          }, 115000);
        }
      } catch {
        if (current) setPreview({request, url: null});
      }
    })();
    return () => { current = false; controller.abort(); if (expires) clearTimeout(expires); };
  }, [request, company, client]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branding || !canManage || busy) return;
    if (branding.logo_path && !isCompanyLogoPath(company, branding.logo_path)) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("logo");
    const remove =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "remove";
    const isUpload = !remove && file instanceof File && file.size > 0;

    if (isUpload && (!formats[file.type] || file.size > 2 * 1024 * 1024)) {
      setError("Choose a PNG, JPEG, or WebP image up to 2 MB.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      let path = remove ? null : branding.logo_path;
      if (isUpload) {
        path = company + "/branding/logo." + formats[file.type];
        const uploaded = await client.storage.from(bucket).upload(path, file, {
          upsert: true,
          contentType: file.type,
          cacheControl: "60",
        });
        if (uploaded.error) throw uploaded.error;
      }
      const saved = await client.rpc("corporate_save_branding", {
        p_company: company,
        p_logo_path: path,
        p_accent_color: fields.get("accent"),
      });
      if (saved.error) throw saved.error;
      form.reset();
      setRevision((value) => value + 1);
      setNotice(remove ? "Company logo removed." : "Company branding saved.");
      if (isCompanyLogoPath(company, branding.logo_path) && branding.logo_path !== path) {
        const cleanup = await client.storage
          .from(bucket)
          .remove([branding.logo_path]);
        if (cleanup.error) {
          setError(
            "Branding saved. The previous image could not be removed from private storage.",
          );
        }
      }
    } catch {
      setError("Could not save company branding.");
    } finally {
      setBusy(false);
    }
  }

  if (!branding) {
    if (!canManage) return null;
    return <section className="panel corp-card" aria-label="Company branding">{settled ? <>
      <AlertBanner tone="danger">Could not load company branding. Check connection and access.</AlertBanner>
      <Button variant="outline" size="sm" onClick={() => setRevision(n => n + 1)}>Retry branding</Button>
    </> : <LoadingIndicator label="Loading company branding…" />}</section>;
  }
  if (!canManage && !branding.logo_path && !branding.accent_color) return null;

  return (
    <section
      className="panel corp-card"
      style={
        branding.accent_color
          ? { borderInlineStart: `4px solid ${branding.accent_color}` }
          : undefined
      }
    >
      <div className="corp-card-head">
        <div>
          <h2>
            <Palette size={16} aria-hidden="true" /> Company branding
          </h2>
          <p className="ds-caption">
            Private organization logo and accent color shown on managed surfaces.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={busy} leftIcon={<RefreshCw size={14} />}
          onClick={() => {setNotice(""); setError(""); setRevision(n => n + 1);}}>Refresh branding</Button>
        {branding.accent_color && (
          <span className="corp-color-chip ds-mono">
            <span
              className="corp-color-dot"
              style={{ background: branding.accent_color }}
              aria-hidden="true"
            />
            {branding.accent_color.toUpperCase()}
          </span>
        )}
      </div>

      {logoPending && <LoadingIndicator label="Loading private logo…" />}
      {logoFailed && <AlertBanner tone="warning">Logo preview unavailable or expired. Refresh branding to retry.</AlertBanner>}
      {logo && (
        <div className="corp-logo-preview">
          <img src={logo} alt="Company logo" width={88} height={88} />
          <div className="u-stack-sm">
            <strong>Current organization logo</strong>
            <span className="ds-caption">
              Stored privately in encrypted company media storage.
            </span>
          </div>
        </div>
      )}

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}

      {canManage && (
        <form
          key={revision}
          className="u-stack-md"
          onSubmit={(event) => void save(event)}
        >
          <div className="ds-form-grid">
            <label className="ds-field">
              <span className="ds-label">Logo (PNG, JPEG, or WebP · max 2 MB)</span>
              <input
                className="ds-file-input"
                name="logo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
              />
            </label>

            <label className="ds-field">
              <span className="ds-label">Brand accent color</span>
              <div className="corp-color-input-row">
                <input
                  className="corp-color-picker"
                  name="accent"
                  type="color"
                  value={accentPreview || defaultBrandingAccent()}
                  onChange={(e) => setAccentDraft({request, value: e.target.value})}
                />
                <span className="ds-mono ds-caption">
                  {(accentPreview || defaultBrandingAccent()).toUpperCase()}
                </span>
              </div>
            </label>
          </div>

          <div className="ds-form-actions">
            {branding.logo_path && (
              <Button
                type="submit"
                variant="danger"
                size="sm"
                value="remove"
                disabled={busy}
                leftIcon={<Trash2 size={14} />}
              >
                Remove logo
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={busy}
              leftIcon={<Upload size={14} />}
            >
              Save branding
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
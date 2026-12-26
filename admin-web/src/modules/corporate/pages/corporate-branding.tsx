import { useEffect, useState, type FormEvent } from "react";
import { Palette, Trash2, Upload } from "lucide-react";
import { AlertBanner, Button, LoadingIndicator } from "../../../design-system";
import type { connect } from "../../../shared/lib/hosted";

const bucket = "corporate-private-media";
const formats: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

type Branding = { logo_path: string | null; accent_color: string | null };

function defaultBrandingAccent() {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return "";
  context.fillStyle = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-brand-editor-default")
    .trim();
  return context.fillStyle;
}

export function CorporateBranding({
  client,
  company,
  canManage,
}: {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
  canManage: boolean;
}) {
  const [branding, setBranding] = useState<Branding | null>(null);
  const [logo, setLogo] = useState("");
  const [accentPreview, setAccentPreview] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await client.rpc("corporate_company_branding", {
        p_company: company,
      });
      if (!current) return;
      if (result.error) { setError("Could not load company branding. Check connection and access."); return; }
      const values: Branding = result.data[0] ?? {
        logo_path: null,
        accent_color: null,
      };
      setBranding(values);
      setAccentPreview(values.accent_color ?? defaultBrandingAccent());
      if (!values.logo_path) {
        setLogo("");
        return;
      }
      const signed = await client.storage
        .from(bucket)
        .createSignedUrl(values.logo_path, 120);
      if (current) setLogo(signed.data?.signedUrl ?? "");
    })();
    return () => {
      current = false;
    };
  }, [client, company, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branding) return;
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
      if (branding.logo_path && branding.logo_path !== path) {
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
    return <section className="panel corp-card" aria-label="Company branding">{error ? <AlertBanner tone="danger">{error}</AlertBanner> : <LoadingIndicator label="Loading company branding…" />}</section>;
  }
  if (!canManage && !logo && !branding.accent_color) return null;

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
                  onChange={(e) => setAccentPreview(e.target.value)}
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
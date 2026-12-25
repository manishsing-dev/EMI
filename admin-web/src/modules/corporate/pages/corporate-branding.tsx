import { useEffect, useState, type FormEvent } from "react";
import type { connect } from "../../../shared/lib/hosted";

const bucket = "corporate-private-media";
const formats: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
type Branding = { logo_path: string | null; accent_color: string | null };

function defaultBrandingAccent() {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return "";
  context.fillStyle = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-brand-editor-default")
    .trim();
  return context.fillStyle;
}

export function CorporateBranding({ client, company, canManage }: {
  client: NonNullable<ReturnType<typeof connect>>;
  company: string;
  canManage: boolean;
}) {
  const [branding, setBranding] = useState<Branding | null>(null);
  const [logo, setLogo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await client.rpc("corporate_company_branding", { p_company: company });
      if (!current || result.error) return;
      const values = result.data[0] ?? { logo_path: null, accent_color: null };
      setBranding(values);
      if (!values.logo_path) {
        setLogo("");
        return;
      }
      const signed = await client.storage.from(bucket).createSignedUrl(values.logo_path, 120);
      if (current) setLogo(signed.data?.signedUrl ?? "");
    })();
    return () => { current = false; };
  }, [client, company, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branding) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("logo");
    const remove = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "remove";
    const isUpload = !remove && file instanceof File && file.size > 0;
    if (isUpload && (!formats[file.type] || file.size > 2 * 1024 * 1024)) {
      setError("Choose a PNG, JPEG, or WebP image up to 2 MB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let path = remove ? null : branding.logo_path;
      if (isUpload) {
        path = company + "/branding/logo." + formats[file.type];
        const uploaded = await client.storage.from(bucket).upload(path, file, {
          upsert: true, contentType: file.type, cacheControl: "60",
        });
        if (uploaded.error) throw uploaded.error;
      }
      const saved = await client.rpc("corporate_save_branding", {
        p_company: company, p_logo_path: path, p_accent_color: fields.get("accent"),
      });
      if (saved.error) throw saved.error;
      form.reset();
      setRevision(value => value + 1);
      if (branding.logo_path && branding.logo_path !== path) {
        const cleanup = await client.storage.from(bucket).remove([branding.logo_path]);
        if (cleanup.error) setError("Branding saved. The previous image could not be removed from private storage.");
      }
    } catch { setError("Could not save company branding."); }
    finally { setBusy(false); }
  }

  if (!branding || (!canManage && !logo && !branding.accent_color)) return null;
  return <section className="panel" style={branding.accent_color ? { borderInlineStart: "4px solid " + branding.accent_color } : undefined}>
    <h2>Company branding</h2>
    {logo && <img src={logo} alt="Company logo" width={96} height={96} style={{ objectFit: "contain" }} />}
    {error && <p role="alert">{error}</p>}
    {canManage && <form key={revision} onSubmit={event => void save(event)}>
      <label>Logo <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" /></label>
      <label>Accent color <input name="accent" type="color" defaultValue={branding.accent_color ?? defaultBrandingAccent()} /></label>
      <button disabled={busy}>Save branding</button>
      {branding.logo_path && <button value="remove" disabled={busy}>Remove logo</button>}
    </form>}
  </section>;
}

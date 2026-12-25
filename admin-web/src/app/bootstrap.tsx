import { createRoot } from "react-dom/client";
import { ShieldCheck } from "lucide-react";
import "../design-system/tokens.scss";
import "../modules/corporate/corporate-applications.css";
import { DesignSystemProvider } from "../design-system";
import "@fontsource-variable/inter";
import "../design-system/utilities/design-system.css";
import "../styles/style.css";
import "../styles/retail.css";
import "../design-system/utilities/responsive.css";
import "../design-system/utilities/shared-components.scss";
import "../modules/dashboard/dashboard.scss";
import "../modules/learning/learning-center.css";
import "../design-system/utilities/application.scss";
import { AuthProvider } from "../modules/auth/AuthContext";
import { App } from "./App";

const root = createRoot(document.getElementById("root")!);
const hasSupabaseConfig =
  Boolean(import.meta.env.VITE_SUPABASE_URL) &&
  Boolean(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"));
const useDemo = import.meta.env.MODE === "demo";

if (import.meta.env.PROD && !useDemo && hasSupabaseConfig && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch(() => {});
  });
}

root.render(
  <div className="loading">
    <ShieldCheck />
    Opening EMIGuard…
  </div>,
);

if (useDemo) {
  import("../modules/data/lib/db")
    .then(async ({ demoWorkspace }) => {
      const workspace = await demoWorkspace();
      const initial = await workspace.snapshot();
      root.render(
        <AuthProvider>
          <DesignSystemProvider>
            <App initial={initial} workspace={workspace} />
          </DesignSystemProvider>
        </AuthProvider>,
      );
    })
    .catch(() =>
      root.render(
        <p>Unable to open demo storage. Close other demo tabs and reload.</p>,
      ),
    );
} else if (!hasSupabaseConfig) {
  root.render(
    <main className="panel" role="alert">
      <h1>
        <ShieldCheck /> Supabase setup required
      </h1>
      <p>
        This EMIGuard build requires a valid HTTPS <code>VITE_SUPABASE_URL</code> and{" "}
        <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (<code>sb_publishable_*</code>). Demo mode is
        disabled outside explicit <code>--mode demo</code> builds.
      </p>
    </main>,
  );
} else {
  import("../modules/auth/pages/auth")
    .then(({ Auth }) =>
      root.render(
        <AuthProvider>
          <DesignSystemProvider>
            <Auth Dashboard={App} />
          </DesignSystemProvider>
        </AuthProvider>,
      ),
    )
    .catch(() => root.render(<p>Unable to load sign-in. Reload the page.</p>));
}

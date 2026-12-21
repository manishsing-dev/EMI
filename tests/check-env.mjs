const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } =
  process.env;
if (
  !url ||
  !key?.startsWith("sb_publishable_") ||
  new URL(url).protocol !== "https:"
)
  throw Error("Missing HTTPS Supabase URL or publishable key");

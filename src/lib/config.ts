// Public values (safe in the browser). The publishable key comes from .env (VITE_SUPABASE_PUBLISHABLE_KEY).
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string) || "https://ptzdiwpzeudfxynuyfsb.supabase.co";
export const PUBLISHABLE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string);
export const WIDGET_FN = `${SUPABASE_URL}/functions/v1/widget`;
// Where client sites load the widget from (the public widget host, e.g. Vercel). Falls back to this app's own address.
export const WIDGET_ORIGIN = ((import.meta.env.VITE_WIDGET_ORIGIN as string) || location.origin).replace(/\/+$/, "");

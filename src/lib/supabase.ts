import { createClient } from "@supabase/supabase-js";
import { PUBLISHABLE_KEY, SUPABASE_URL, WIDGET_FN } from "./config";

/**
 * Local owner mode (npm run dev): no login. Requests go through the dev server at /sb, which adds the owner key
 * from .env.local, and Row Level Security maps that key to the owner. Production builds use normal sign-in.
 */
export const LOCAL_OWNER = import.meta.env.DEV;

export const supabase = LOCAL_OWNER
  ? createClient(`${location.origin}/sb`, PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { "x-agentio-local": "1" } },
    })
  : createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
export { PUBLISHABLE_KEY, SUPABASE_URL, WIDGET_FN };

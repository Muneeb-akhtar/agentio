import { createClient } from "npm:@supabase/supabase-js@2";

function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    const parsed = JSON.parse(raw);
    return parsed.default ?? Object.values(parsed)[0];
  }
  throw new Error("No service key in environment");
}

export const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
export const admin = createClient(SUPABASE_URL, serviceKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

let cachedSecret: string | null = null;
export async function internalSecret(): Promise<string> {
  if (cachedSecret) return cachedSecret;
  const { data, error } = await admin.rpc("internal_secret");
  if (error) throw error;
  cachedSecret = data as string;
  return cachedSecret;
}

// gte-small: 384-dim, English, truncates past 512 tokens. Built into Supabase, free.
// deno-lint-ignore no-explicit-any
const session = new (globalThis as any).Supabase.ai.Session("gte-small");
export async function embed(text: string): Promise<number[]> {
  const out = await session.run(text, { mean_pool: true, normalize: true });
  return Array.from(out as ArrayLike<number>);
}

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-agentio-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

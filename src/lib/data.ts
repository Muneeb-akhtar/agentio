// All dashboard data access. Every query runs as the signed-in owner, so RLS scopes it to their own websites.
import { supabase, WIDGET_FN, PUBLISHABLE_KEY } from "./supabase";

export type Bot = {
  id: string; name: string; site_url: string; public_key: string; allowed_domains: string[];
  welcome_message: string; color: string; status: "new" | "indexing" | "ready" | "error";
  page_limit: number; daily_message_limit: number; miss_mode: "say" | "lead" | "whatsapp"; contact: string | null; created_at: string;
};
export type Usage = { bot_id: string; questions: number; answered: number; unanswered_open: number; visitors: number; last_question_at: string | null; prev_questions: number };
export type PageStat = { bot_id: string; done: number; failed: number; pending: number };
export type Job = { bot_id: string; status: string; pages_found: number; pages_done: number; error: string | null; created_at: string; finished_at: string | null };
export type Log = { id: number; bot_id: string; question: string; answer: string | null; answered: boolean | null; resolved: boolean; rating: number | null; page_url: string | null; visitor_id: string | null; created_at: string; sources: { url: string; title: string }[] };
export type Page = { id: string; url: string; title: string | null; status: string; error: string | null; last_crawled_at: string | null };
export type Answer = { id: string; bot_id: string; question: string; answer: string; created_at: string };

/** Turn any Supabase/network error into a sentence a person can act on. */
export function friendly(e: unknown): string {
  const msg = typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e);
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return "Can't reach the server. Check your internet and try again.";
  if (/JWT|session|not authenticated|401/i.test(msg)) return "Your session ended. Please sign in again.";
  if (/bots_site_url_http/.test(msg)) return "The website address must start with http:// or https://";
  if (/bots_name_len/.test(msg)) return "Give the website a name (up to 80 characters).";
  if (/bots_color_hex/.test(msg)) return "Pick a colour like #1B1B20.";
  if (/bots_domains_shape/.test(msg)) return "Allowed domains should look like shop.com (no https://, slashes or spaces), up to 20.";
  if (/bots_daily_limit/.test(msg)) return "Daily limit must be between 1 and 5,000.";
  if (/bots_welcome_len/.test(msg)) return "Welcome message is too long (500 characters max).";
  if (/row-level security|permission denied/i.test(msg)) return "You don't have access to that.";
  return msg.length > 160 ? msg.slice(0, 160) + "…" : msg;
}

async function must<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

const BOT_COLS = "id,name,site_url,public_key,allowed_domains,welcome_message,color,status,page_limit,daily_message_limit,miss_mode,contact,created_at";

export const api = {
  bots: () => must<Bot[]>(supabase.from("bots").select(BOT_COLS).order("created_at")),
  usage: (days = 7) => must<Usage[]>(supabase.rpc("usage_by_bot", { p_days: days })),
  daily: (days = 14) => must<{ day: string; bot_id: string; questions: number }[]>(supabase.rpc("usage_daily", { p_days: days })),
  pageStats: () => must<PageStat[]>(supabase.rpc("page_stats")),
  jobs: () => must<Job[]>(supabase.from("crawl_jobs").select("bot_id,status,pages_found,pages_done,error,created_at,finished_at").order("created_at", { ascending: false }).limit(200)),
  logs: (opts: { botId?: string; filter?: "" | "missed" | "down"; q?: string; limit?: number } = {}) => {
    let query = supabase.from("chat_logs").select("id,bot_id,question,answer,answered,resolved,rating,page_url,visitor_id,created_at,sources").order("created_at", { ascending: false }).limit(opts.limit ?? 200);
    if (opts.botId) query = query.eq("bot_id", opts.botId);
    if (opts.filter === "missed") query = query.eq("answered", false).eq("resolved", false);
    if (opts.filter === "down") query = query.eq("rating", -1);
    if (opts.q) query = query.ilike("question", `%${opts.q.replace(/[%_,()]/g, " ")}%`);
    return must<Log[]>(query);
  },
  pages: (botId: string) => must<Page[]>(supabase.from("pages").select("id,url,title,status,error,last_crawled_at").eq("bot_id", botId).order("status").order("url").limit(500)),
  answers: (botId: string) => must<Answer[]>(supabase.from("answers").select("id,bot_id,question,answer,created_at").eq("bot_id", botId).order("created_at", { ascending: false })),

  async addBot(name: string, url: string) {
    const site = normalizeUrl(url);
    const bot = await must<Bot>(supabase.from("bots").insert({ name: name.trim(), site_url: site }).select(BOT_COLS).single());
    await api.crawl(bot.id).catch(() => undefined); // the bot exists either way; the card shows a Re-crawl button if this failed
    return bot;
  },
  updateBot: (id: string, patch: Partial<Pick<Bot, "name" | "site_url" | "allowed_domains" | "welcome_message" | "color" | "daily_message_limit" | "miss_mode" | "contact">>) =>
    must<Bot>(supabase.from("bots").update(patch).eq("id", id).select(BOT_COLS).single()),
  deleteBot: (id: string) => must(supabase.from("bots").delete().eq("id", id)),
  async crawl(botId: string) {
    const { data, error } = await supabase.functions.invoke("crawl", { body: { action: "start", bot_id: botId } });
    if (error) {
      const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
      throw new Error(body?.error ?? error.message);
    }
    return data as { job_id: string; resumed?: boolean };
  },
  async saveAnswer(botId: string, question: string, answer: string, logIds: number[] = []) {
    await must(supabase.from("answers").insert({ bot_id: botId, question: question.trim(), answer: answer.trim() }));
    if (logIds.length) await api.resolveLogs(logIds);
  },
  updateAnswer: (id: string, answer: string) => must(supabase.from("answers").update({ answer: answer.trim() }).eq("id", id)),
  deleteAnswer: (id: string) => must(supabase.from("answers").delete().eq("id", id)),
  resolveLogs: (ids: number[], resolved = true) => must(supabase.from("chat_logs").update({ resolved }).in("id", ids)),
  async health(): Promise<{ gemini: boolean; groq: boolean }> {
    const res = await fetch(WIDGET_FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: PUBLISHABLE_KEY }, body: JSON.stringify({ action: "health" }) });
    if (!res.ok) throw new Error(`Health check failed (${res.status})`);
    return res.json();
  },
};

export function normalizeUrl(input: string) {
  let s = input.trim();
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  const u = new URL(s); // throws on nonsense
  if (!u.hostname.includes(".")) throw new Error("That doesn't look like a website address.");
  return u.origin + (u.pathname === "/" ? "/" : u.pathname);
}

export const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

/** Group open misses by question text (case-insensitive), most asked first. */
export function groupMisses(logs: Log[]) {
  const m = new Map<string, { question: string; count: number; last: string; ids: number[]; bot_id: string }>();
  for (const l of logs) {
    if (l.answered !== false || l.resolved) continue;
    const k = l.bot_id + "|" + l.question.trim().toLowerCase();
    const g = m.get(k);
    if (g) {
      g.count++;
      g.ids.push(l.id);
    } else m.set(k, { question: l.question.trim(), count: 1, last: l.created_at, ids: [l.id], bot_id: l.bot_id });
  }
  return [...m.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

export function ago(iso: string | null) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
export const n = (x: number) => x.toLocaleString();

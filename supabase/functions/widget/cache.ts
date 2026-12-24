// Saved answers to repeated questions, so they don't use the AI again.
// The key ignores case, punctuation, word order and filler words ("What is the price of Dukaan?" = "dukaan price"),
// but keeps every word that can change the answer (not, without, who, when, numbers...). A near match is never enough:
// a wrong saved answer hurts more than one extra AI call.
import { admin } from "./admin.ts";

// Raise this whenever the prompt or the search changes, so answers written by the old code are dropped.
const CODE_VERSION = 7;
const DAYS = 7;

const FILLER = new Set("a an the is are am was were be do does did i me my we our you your u of for to in on at it its this that there s what whats which please pls plz tell know want can could would will hi hello hey salam and about any have has get much many kindly".split(" "));
const SAME: Record<string, string> = { cost: "price", costs: "price", prices: "price", pricing: "price", rate: "price", rates: "price", plans: "plan", packages: "plan", package: "plan", counters: "counter", branches: "branch", shops: "shop", printers: "printer", features: "feature" };
// With these words, order or direction matters ("from Brand to Dukaan"): keep the question as typed.
const ORDERED = /\b(from|than|versus|vs|before|after|instead|over|between|into)\b/;

// Answers with tables are saved apart from those for chat windows that can't draw them.
export function cacheKey(question: string, botName = "", tables = false): string | null {
  const key = questionKey(question, botName);
  return key && tables ? `table: ${key}` : key;
}

function questionKey(question: string, botName: string): string | null {
  const text = question.normalize("NFKC").toLowerCase().replace(/[’']/g, "").replace(/(\d),(?=\d{3})/g, "$1");
  const words = text.match(/[\p{L}\p{M}\p{N}]+(?:\.\d+)?/gu) ?? [];
  if (!words.length || words.length > 40) return null;
  if (ORDERED.test(text)) return words.join(" ").slice(0, 300);
  // "how much is X" asks the price; any other "how many/how much" keeps its words.
  const own = new Set(botName.toLowerCase().split(/\s+/)); // on its own website, "ZAP POS price" = "price"
  const price = /\bhow much (is|are|does|do|for)\b/.test(text);
  const kept = words.filter((w, i) => {
    if (w === "how") return !price;
    if (w === "many" || w === "much") return words[i - 1] === "how" && !price;
    return !FILLER.has(w) && !own.has(w);
  }).map((w) => SAME[w] ?? w);
  if (price) kept.push("price");
  if (!kept.length) return words.join(" ");
  return [...new Set(kept)].sort().join(" ").slice(0, 300);
}

export type Saved = { answer: string; sources: { url: string; title: string }[] };
type Scope = { id: string; knowledge_version: number };
const version = (bot: Scope) => `${CODE_VERSION}.${bot.knowledge_version}`;

export async function savedAnswer(bot: Scope, key: string): Promise<Saved | null> {
  const { data, error } = await admin.from("answer_cache").select("answer, sources").eq("bot_id", bot.id).eq("key", key)
    .eq("version", version(bot)).gte("created_at", new Date(Date.now() - DAYS * 86_400_000).toISOString()).maybeSingle();
  if (error) console.error("answer cache", error);
  return (data as Saved) ?? null;
}

export async function saveAnswer(bot: Scope, key: string, saved: Saved) {
  const { error } = await admin.from("answer_cache")
    .upsert({ bot_id: bot.id, key, version: version(bot), ...saved, created_at: new Date().toISOString() }, { onConflict: "bot_id,key" });
  if (error) console.error("answer cache", error);
}

// A visitor marked the answer unhelpful: write a fresh one next time.
export async function dropAnswer(bot: { id: string; name: string }, question: string) {
  const keys = [false, true].map((tables) => cacheKey(question, bot.name, tables)).filter((k) => k !== null);
  if (keys.length) await admin.from("answer_cache").delete().eq("bot_id", bot.id).in("key", keys);
}

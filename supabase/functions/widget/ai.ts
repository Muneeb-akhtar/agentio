// Swappable free answer providers. Default order: Gemini free tier, then Groq free tier.
// Keys are Supabase Edge Function secrets: GEMINI_API_KEY, GROQ_API_KEY (optional GEMINI_MODEL, GROQ_MODEL, AI_PROVIDERS).

export type ChatTurn = { role: "user" | "assistant"; content: string };
export class RateLimited extends Error {}
export class CutOff extends Error {} // the answer stopped before its end

export interface Provider {
  name: string;
  available(): boolean;
  stream(system: string, turns: ChatTurn[]): AsyncGenerator<string>;
}

const env = (k: string) => Deno.env.get(k) ?? "";

async function* sseLines(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
  if (buf.startsWith("data:")) yield buf.slice(5).trim(); // the last line can come without a line break
}

async function check(res: Response, name: string) {
  if (res.status === 429) throw new RateLimited(`${name} rate limited`);
  if (!res.ok || !res.body) throw new Error(`${name} error ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

export const gemini: Provider = {
  name: "gemini",
  available: () => !!env("GEMINI_API_KEY"),
  async *stream(system, turns) {
    const model = env("GEMINI_MODEL") || "gemini-3.5-flash-lite";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env("GEMINI_API_KEY") },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] })),
        generationConfig: { temperature: 0, maxOutputTokens: 1024 },
      }),
      signal: AbortSignal.timeout(30000),
    });
    await check(res, "gemini");
    let finish = "";
    for await (const data of sseLines(res)) {
      const json = JSON.parse(data);
      for (const part of json.candidates?.[0]?.content?.parts ?? []) {
        if (typeof part.text === "string" && !part.thought) yield part.text;
      }
      finish = json.candidates?.[0]?.finishReason ?? finish;
    }
    if (finish !== "STOP") throw new CutOff(`gemini stopped early: ${finish || "no reason"}`);
  },
};

export const groq: Provider = {
  name: "groq",
  available: () => !!env("GROQ_API_KEY"),
  async *stream(system, turns) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env("GROQ_API_KEY")}` },
      body: JSON.stringify({
        model: env("GROQ_MODEL") || "openai/gpt-oss-120b",
        stream: true,
        temperature: 0,
        max_tokens: 1024,
        messages: [{ role: "system", content: system }, ...turns],
      }),
      signal: AbortSignal.timeout(30000),
    });
    await check(res, "groq");
    for await (const data of sseLines(res)) {
      if (data === "[DONE]") break;
      const text = JSON.parse(data).choices?.[0]?.delta?.content;
      if (text) yield text;
    }
  },
};

const registry: Record<string, Provider> = { gemini, groq };

export function providers(): Provider[] {
  const order = (env("AI_PROVIDERS") || "gemini,groq").split(",").map((s) => s.trim());
  return order.map((n) => registry[n]).filter((p) => p && p.available());
}

// One short, non-streamed reply. Used to rewrite a question for search; null when no provider answers in time.
export async function quick(system: string, text: string, timeoutMs = 4000): Promise<string | null> {
  const p = providers()[0];
  if (!p) return null;
  const run = (async () => {
    let out = "";
    for await (const t of p.stream(system, [{ role: "user", content: text }])) out += t;
    return out.trim() || null;
  })().catch((e) => {
    console.error("[quick]", e instanceof RateLimited ? "rate limited" : e);
    return null;
  });
  return await Promise.race([run, new Promise<null>((r) => setTimeout(() => r(null), timeoutMs))]);
}

// Agentio crawler: discovers a site's pages, extracts text, chunks it and embeds it with gte-small.
// Actions: start (signed-in owner), discover + process (internal, self-chaining one page per run).
import * as cheerio from "npm:cheerio@1.0.0";
import { admin, cors, embed, internalSecret, json, SUPABASE_URL } from "./admin.ts";

const UA = "AgentioBot/0.1 (+https://agentio.app/bot)";
const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|svg|ico|css|js|json|xml|zip|gz|mp4|mp3|mov|avi|woff2?|ttf|eot|docx?|xlsx?|pptx?)$/i;
const EMBED_BUDGET_MS = 900; // stay well under the 2s CPU limit per worker
const CHUNK_CHARS = 1100;

type Rules = { disallow: string[]; sitemaps: string[] };

async function fetchText(url: string, timeoutMs = 15000): Promise<Response | null> {
  try {
    return await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5" },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return null;
  }
}

async function robots(origin: string): Promise<Rules> {
  const rules: Rules = { disallow: [], sitemaps: [] };
  const res = await fetchText(`${origin}/robots.txt`, 8000);
  if (!res || !res.ok) return rules;
  let applies = false;
  for (const raw of (await res.text()).split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const [, key, value] = m;
    const k = key.toLowerCase();
    if (k === "sitemap") rules.sitemaps.push(value);
    else if (k === "user-agent") applies = value === "*" || /agentio/i.test(value);
    else if (k === "disallow" && applies && value) rules.disallow.push(value);
  }
  return rules;
}

function allowed(url: URL, rules: Rules) {
  return !rules.disallow.some((p) => url.pathname.startsWith(p.replace(/\*.*$/, "")));
}

function sameSite(a: URL, b: URL) {
  return a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "");
}

function normalize(href: string, base: URL): URL | null {
  try {
    const u = new URL(href, base);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = "";
    u.search = "";
    if (SKIP_EXT.test(u.pathname)) return null;
    return u;
  } catch {
    return null;
  }
}

async function readSitemaps(start: string[], base: URL, rules: Rules, limit: number): Promise<string[]> {
  const queue = [...start];
  const seen = new Set<string>();
  const pages = new Set<string>();
  let fetched = 0;
  while (queue.length && pages.size < limit && fetched < 15) {
    const sm = queue.shift()!;
    if (seen.has(sm)) continue;
    seen.add(sm);
    const res = await fetchText(sm, 15000);
    fetched++;
    if (!res || !res.ok) continue;
    const xml = await res.text();
    const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex/i.test(xml)) {
      queue.push(...locs);
      continue;
    }
    for (const loc of locs) {
      const u = normalize(loc, base);
      if (u && sameSite(u, base) && allowed(u, rules)) pages.add(u.toString());
      if (pages.size >= limit) break;
    }
  }
  return [...pages];
}

const clean = (t: string) => t.replace(/\s+/g, " ").trim();

// Phone, email, WhatsApp and social links, which most sites only show in the header or footer.
function contactLines($: cheerio.CheerioAPI): string[] {
  const phones = new Map<string, string>();
  const emails = new Set<string>();
  const whatsapp = new Set<string>();
  const social = new Set<string>();
  const addPhone = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    // the last 9 digits identify a number, however its prefix is written
    if (digits.length >= 9 && digits.length <= 15 && !phones.has(digits.slice(-9))) phones.set(digits.slice(-9), clean(raw));
  };
  $("a[href]").each((_, a) => {
    const href = ($(a).attr("href") ?? "").trim();
    if (/^tel:/i.test(href)) addPhone(href.slice(4));
    else if (/^mailto:/i.test(href)) emails.add(href.slice(7).split("?")[0].toLowerCase());
    else if (/(wa\.me\/|whatsapp\.com\/send)/i.test(href)) {
      const n = href.match(/(?:wa\.me\/|phone=)\+?(\d{9,15})/i)?.[1];
      if (n) whatsapp.add("+" + n);
    } else if (/^https?:\/\/(www\.)?(facebook|instagram|linkedin|youtube|tiktok|x|twitter)\.com\/./i.test(href)) social.add(href);
  });
  $("footer,header,[role='contentinfo'],address").find("*").addBack().contents().each((_, n) => {
    if (n.type !== "text") return;
    for (const m of (n.data ?? "").match(/(?<![\w/.-])\+?\d[\d\s()-]{8,16}\d(?![\w/-])/g) ?? []) addPhone(m);
    for (const m of (n.data ?? "").match(/[\w.+-]+@[\w-]+\.[\w.-]*\w/g) ?? []) emails.add(m.toLowerCase());
  });
  const out: string[] = [];
  if (phones.size) out.push(`Phone number: ${[...phones.values()].slice(0, 5).join(", ")}`);
  if (whatsapp.size) out.push(`WhatsApp number: ${[...whatsapp].slice(0, 3).join(", ")}`);
  if (emails.size) out.push(`Email address: ${[...emails].slice(0, 5).join(", ")}`);
  if (out.length && social.size) out.push(`Social media: ${[...social].slice(0, 8).join(", ")}`);
  return out;
}

// "<small>City</small><b>Lahore</b>" is drawn as two pieces but reads as "CityLahore": put a space between
// neighbouring elements, except single letters (animated words).
function spaceNeighbours($: cheerio.CheerioAPI) {
  $("body *").each((_, el) => {
    let next = el.next;
    while (next?.type === "comment") next = next.next;
    if (next?.type !== "tag") return;
    if ($(el).text().trim().length === 1 && $(next).text().trim().length === 1) return;
    $(el).after(" ");
  });
}

type Section = { heading: string; lines: string[]; card?: boolean };

const BLOCKS = "div,p,ul,ol,li,h1,h2,h3,h4,h5,h6,table,section,article,blockquote,pre,dl";

// Cards whose list is built from plain divs (price plans, for example), which the normal reading would miss.
// A list is 3 or more neighbouring divs of the same class with short text; its card is the closest block that is
// repeated beside it, and a one-off list is left out because it is usually a drawn screen, not content.
function findCards($: cheerio.CheerioAPI, root: ReturnType<typeof $>) {
  const cls = (el: Parameters<typeof $>[0]) => ($(el).attr("class") ?? "").trim().split(/\s+/)[0];
  const row = (el: Parameters<typeof $>[0]) => !$(el).find(BLOCKS).length && /\p{L}{2}/u.test($(el).text()) && clean($(el).text()).length <= 160;
  root.find("div").each((_, box) => {
    const rows = $(box).children("div").toArray();
    if (rows.length < 3 || !cls(rows[0]) || !rows.every((r) => cls(r) === cls(rows[0]) && row(r))) return;
    if ($(box).closest("[data-card]").length) return;
    for (let el = $(box); el.length && !el.is(root); el = el.parent()) {
      const name = cls(el);
      if (name && el.siblings().toArray().some((s) => cls(s) === name && s.tagName === (el.get(0) as { tagName: string }).tagName)) {
        el.attr("data-card", "1");
        return;
      }
    }
  });
}

function extract(html: string, url: URL) {
  const $ = cheerio.load(html);
  const title = ($("title").first().text() || $("h1").first().text() || url.pathname).trim().slice(0, 200);
  const links = $("a[href]").map((_, a) => $(a).attr("href")).get() as string[];
  const contact = url.pathname === "/" ? contactLines($) : []; // read before the header and footer are removed
  $("script,style,noscript,svg,iframe,canvas,template,nav,footer,header,aside,form,button,[aria-hidden='true'],[role='navigation'],[role='banner'],[role='contentinfo']").remove();
  spaceNeighbours($);
  let root = $("main").first();
  if (!root.length) root = $("article").first();
  if (!root.length) root = $("[role='main']").first();
  if (!root.length) root = $("body");

  // A short caption right before a text ("<small>CloudPOS</small><p>Yes</p>") says whose text it is: keep it.
  const captionOf = (el: Parameters<typeof $>[0]) => {
    const prev = $(el).prev("small,strong,b,span,label,em");
    const t = clean(prev.text());
    return t && t.length <= 40 && !/[.!?:]$/.test(t) ? `${t}: ` : "";
  };
  // Table rows become one line with their column names ("Plan: Basic; Price: Rs 100").
  const rowText = (tr: Parameters<typeof $>[0]) => {
    const heads = $(tr).closest("table").find("tr").first().children("th").map((_, c) => clean($(c).text())).get() as string[];
    return $(tr).children("td,th").map((i, c) => {
      const t = clean($(c).text());
      return t ? (heads.length > 1 && heads[i] ? `${heads[i]}: ${t}` : t) : null;
    }).get().join("; ");
  };

  const sections: Section[] = [{ heading: "", lines: [] }];
  let last = "";
  findCards($, root);
  root.find("h1,h2,h3,h4,p,li,pre,blockquote,tr,dt,dd,figcaption,[data-card]").each((_, el) => {
    if ($(el).parents("[data-card]").length) return; // the card is read as a whole
    const tag = (el as { tagName: string }).tagName.toLowerCase();
    if ($(el).is("[data-card]")) {
      const lines = $(el).find("*").addBack().toArray()
        .filter((b) => $(b).is(BLOCKS) && !$(b).find(BLOCKS).length)
        .map((b) => clean($(b).text())).filter((t) => /[\p{L}\d]/u.test(t));
      const around = sections.at(-1)!.heading;
      const name = clean($(el).find("h2,h3,h4").first().text()) || lines[0];
      sections.push({ heading: `${around ? around + " " : ""}${name}`.slice(0, 200), lines, card: true }, { heading: around, lines: [] });
      return;
    }
    if (tag !== "li" && $(el).parents("li").length) return; // li already includes its children
    if (tag === "tr" ? $(el).find("tr").length || !$(el).children("td").length : $(el).closest("tr").length && !$(el).closest("tr").find("tr").length) return;
    const text = tag === "tr" ? rowText(el) : clean($(el).text()) && (tag === "p" ? captionOf(el) : "") + clean($(el).text());
    if (!text || text === last) return;
    last = text;
    if (/^h[1-4]$/.test(tag)) sections.push({ heading: text.slice(0, 200), lines: [] });
    else sections.at(-1)!.lines.push(text);
  });
  const withContact = (list: typeof sections) =>
    contact.length ? [...list, { heading: "Contact details: phone, email, WhatsApp, social media pages", lines: contact }] : list;
  // fall back to raw body text if the page uses only divs
  const structured = sections.reduce((n, s) => n + s.lines.join(" ").length, 0);
  if (structured < 200) {
    const body = root.text().replace(/\s+/g, " ").trim();
    if (body.length > structured) return { title, links, sections: withContact([{ heading: "", lines: [body] }]) };
  }
  return { title, links, sections: withContact(sections.filter((s) => s.lines.length)) };
}

function chunk(sections: Section[]) {
  const out: { heading: string; content: string; card?: boolean }[] = [];
  for (const s of sections) {
    let buf = "";
    const pieces = s.lines.flatMap((l) => (l.length > CHUNK_CHARS ? l.match(/[^.!?]+[.!?]*\s*/g) ?? [l] : [l]));
    for (const p of pieces) {
      if (buf && buf.length + p.length > CHUNK_CHARS) {
        out.push({ heading: s.heading, content: buf.trim(), card: s.card });
        buf = "";
      }
      buf += (buf ? "\n" : "") + p.slice(0, CHUNK_CHARS * 2);
    }
    if (buf.trim().length > 30) out.push({ heading: s.heading, content: buf.trim(), card: s.card });
  }
  return out;
}

async function sha256(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function kick(body: Record<string, unknown>) {
  const secret = await internalSecret();
  const send = async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        await fetch(`${SUPABASE_URL}/functions/v1/crawl`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-agentio-secret": secret },
          body: JSON.stringify(body),
        });
        return;
      } catch (e) {
        // Supabase limits how often a function may call itself and says how long to wait. The cron job covers the rest.
        const wait = String(e).match(/Retry after (\d+)\s*ms/i)?.[1];
        if (!wait || attempt >= 3 || Number(wait) > 60_000) return console.error("kick failed", e);
        await new Promise((r) => setTimeout(r, Number(wait) + 500));
      }
    }
  };
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime.waitUntil(send());
}

async function start(req: Request, botId: string) {
  // Owner = signed-in user (hosted dashboard) or the local owner key (dashboard run with npm run dev).
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  let ownerId: string | null = null;
  if (token.split(".").length === 3) {
    const { data: auth } = await admin.auth.getUser(token);
    ownerId = auth?.user?.id ?? null;
  }
  const ownerKey = req.headers.get("x-owner-key");
  if (!ownerId && ownerKey) {
    const { data } = await admin.rpc("owner_for_key", { p_key: ownerKey });
    ownerId = (data as string | null) ?? null;
  }
  if (!ownerId) return json({ error: "Sign in required" }, 401);
  const { data: bot } = await admin.from("bots").select("*").eq("id", botId).eq("owner_id", ownerId).single();
  if (!bot) return json({ error: "Bot not found" }, 404);
  const { data: running } = await admin.from("crawl_jobs").select("id").eq("bot_id", bot.id).in("status", ["queued", "discovering", "crawling"]).limit(1);
  if (running?.length) {
    await kick({ action: "process", job_id: running[0].id });
    return json({ job_id: running[0].id, resumed: true });
  }
  const { data: job, error } = await admin.from("crawl_jobs").insert({ bot_id: bot.id }).select().single();
  if (error) return json({ error: error.message }, 500);
  await admin.from("bots").update({ status: "indexing" }).eq("id", bot.id);
  await kick({ action: "discover", job_id: job.id });
  return json({ job_id: job.id });
}

async function discover(jobId: string) {
  const { data: job } = await admin.from("crawl_jobs").select("*, bots(*)").eq("id", jobId).single();
  if (!job) return json({ error: "job not found" }, 404);
  await admin.from("crawl_jobs").update({ status: "discovering" }).eq("id", jobId);
  const base = new URL(job.bots.site_url);
  const rules = await robots(base.origin);
  const candidates = rules.sitemaps.length ? rules.sitemaps : [`${base.origin}/sitemap.xml`, `${base.origin}/sitemap_index.xml`];
  let urls = await readSitemaps(candidates, base, rules, job.bots.page_limit);
  let mode = "sitemap";
  if (urls.length === 0) {
    mode = "links";
    urls = [base.toString()];
  } else if (!urls.includes(base.toString())) {
    urls = [base.toString(), ...urls].slice(0, job.bots.page_limit);
  }
  const rows = urls.map((url) => ({ bot_id: job.bot_id, job_id: jobId, url, status: "pending", attempts: 0, error: null, claimed_at: null }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("pages").upsert(rows.slice(i, i + 500), { onConflict: "bot_id,url" });
    if (error) {
      await admin.from("crawl_jobs").update({ status: "error", error: error.message }).eq("id", jobId);
      return json({ error: error.message }, 500);
    }
  }
  await admin.from("crawl_jobs").update({ status: "crawling", mode, pages_found: rows.length }).eq("id", jobId);
  await kick({ action: "process", job_id: jobId });
  return json({ ok: true, pages: rows.length, mode });
}

async function touch(jobId: string) {
  await admin.from("crawl_jobs").update({ last_activity_at: new Date().toISOString() }).eq("id", jobId);
}

// Embed a few chunks per run: gte-small inference counts toward the 2s CPU limit.
async function embedBatch(jobId: string, botId: string) {
  const t0 = performance.now();
  let done = 0;
  while (performance.now() - t0 < EMBED_BUDGET_MS) {
    const { data: rows, error } = await admin.rpc("claim_chunks", { p_bot: botId, p_n: 1 });
    if (error) throw error;
    const c = rows?.[0];
    if (!c) break;
    const embedding = await embed(`${c.title ?? ""}\n${c.heading ?? ""}\n${c.content}`);
    await admin.from("chunks").update({ embedding: JSON.stringify(embedding) }).eq("id", c.id);
    done++;
  }
  if (done > 0) {
    await touch(jobId);
    await kick({ action: "process", job_id: jobId });
  } else {
    await admin.rpc("refresh_job", { p_job: jobId });
  }
  return json({ ok: true, embedded: done });
}

async function processPage(jobId: string) {
  const { data: job } = await admin.from("crawl_jobs").select("status, mode, bot_id, bots(site_url, page_limit, cta_url)").eq("id", jobId).single();
  if (!job || job.status === "done" || job.status === "error") return json({ ok: true, finished: true });
  const { data: claimed } = await admin.rpc("claim_next_page", { p_job: jobId });
  const page = claimed?.[0];
  if (!page) return await embedBatch(jobId, job.bot_id);
  await touch(jobId);

  const next = () => kick({ action: "process", job_id: jobId });
  const fail = async (status: "skipped" | "error", msg: string) => {
    await admin.from("pages").update({ status, error: msg, last_crawled_at: new Date().toISOString() }).eq("id", page.id);
    await next();
    return json({ ok: true, page: page.url, status, msg });
  };

  const res = await fetchText(page.url);
  if (!res) return fail("error", "fetch failed");
  if (!res.ok) return fail("error", `HTTP ${res.status}`);
  if (!(res.headers.get("content-type") ?? "").includes("html")) return fail("skipped", "not HTML");
  const html = await res.text();
  // deno-lint-ignore no-explicit-any
  const bot = (job as any).bots;
  const base = new URL(bot.site_url);
  const { title, links, sections } = extract(html.slice(0, 1_000_000), new URL(res.url || page.url));

  if (job.mode === "links") {
    const rules = await robots(base.origin);
    const { count } = await admin.from("pages").select("id", { count: "exact", head: true }).eq("job_id", jobId);
    const room = bot.page_limit - (count ?? 0);
    if (room > 0) {
      const found = new Set<string>();
      for (const href of links) {
        const u = normalize(href, new URL(page.url));
        if (u && sameSite(u, base) && allowed(u, rules)) found.add(u.toString());
        if (found.size >= room) break;
      }
      if (found.size) {
        await admin.from("pages").upsert(
          [...found].map((url) => ({ bot_id: page.bot_id, job_id: jobId, url })),
          { onConflict: "bot_id,url", ignoreDuplicates: true },
        );
      }
    }
  }

  const fullText = sections.map((s) => s.heading + "\n" + s.lines.join("\n")).join("\n");
  if (fullText.trim().length < 80) return fail("skipped", "little text (may need JavaScript)");
  const hash = await sha256(fullText);
  if (hash !== page.content_hash) {
    // The same cards are often repeated on every page and would crowd everything else out of the search:
    // keep them on the home page, on the page the bot sells from, and otherwise only where they are first seen.
    const home = new URL(page.url).pathname === "/" || page.url === bot.cta_url;
    const parts: ReturnType<typeof chunk> = [];
    for (const p of chunk(sections)) {
      if (p.card && !home) {
        const { data: seen } = await admin.from("chunks").select("id").eq("bot_id", page.bot_id).eq("content", p.content).neq("page_id", page.id).limit(1);
        if (seen?.length) continue;
      }
      parts.push(p);
    }
    const rows = parts.slice(0, 80).map((p) => ({
      bot_id: page.bot_id, page_id: page.id, url: page.url, title, heading: p.heading || null, content: p.content,
    }));
    await admin.from("chunks").delete().eq("page_id", page.id);
    if (rows.length) {
      const { error } = await admin.from("chunks").insert(rows);
      if (error) return fail("error", error.message);
    }
  }
  await admin.from("pages").update({ status: "done", title, content_hash: hash, error: null, last_crawled_at: new Date().toISOString() }).eq("id", page.id);
  await next();
  return json({ ok: true, page: page.url });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    if (body.action === "start") return await start(req, body.bot_id);
    if (req.headers.get("x-agentio-secret") !== (await internalSecret())) return json({ error: "forbidden" }, 403);
    if (body.action === "discover") return await discover(body.job_id);
    if (body.action === "process") return await processPage(body.job_id);
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});

// The chat window that runs inside client websites (loaded in an iframe by public/widget.js).
// Plain TypeScript, no React, so it stays tiny. Talks only to the public `widget` Edge Function.
import "./widget.css";

import { WIDGET_FN as URL_FN, PUBLISHABLE_KEY as KEY } from "../lib/config";
const META = "\u0000META:";
const params = new URLSearchParams(location.search);
const botKey = params.get("key") ?? "";
const pageUrl = params.get("page") || document.referrer || "";
const isPreview = params.get("preview") === "1";
const root = document.getElementById("w")!;

type Config = { name: string; welcome_message: string; color: string; ready: boolean; hosts: string[]; error?: string };
type Turn = { role: "user" | "assistant"; content: string };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

const ROBOT = '<svg viewBox="8 4 48 56" aria-hidden="true"><path d="M32 19V12" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><circle cx="32" cy="10" r="4.6" fill="#fff"/><path d="M23 18h18a12 12 0 0 1 12 12v10a12 12 0 0 1-12 12H24l-7.5 5.2c-.9.6-2-.2-1.8-1.2l1.1-6.3A12 12 0 0 1 11 40V30a12 12 0 0 1 12-12z" fill="#fff"/><rect x="17" y="25" width="30" height="20" rx="10" fill="#0b1220"/><g class="eyes" fill="#fff"><ellipse cx="25.5" cy="35" rx="3.4" ry="4"/><ellipse cx="38.5" cy="35" rx="3.4" ry="4"/></g></svg>';
const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ARROW = icon('<path d="M5 12h14M13 6l6 6-6 6"/>');
const THUMB = '<path d="M7 11v9H4v-9zM7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9h5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.300 20H7"/>';
const WHATSAPP = icon('<path d="M12 2a10 10 0 0 0-8.6 15.100L2 22l5-1.300A10 10 0 1 0 12 2zm5.600 14c-.2.700-1.400 1.300-1.900 1.300-.5.100-1.100.1-1.800-.1-3.600-1.200-5.900-4.600-6.100-4.900-.2-.2-1.300-1.800-1.300-3.400s.8-2.300 1.100-2.700c.3-.3.600-.4.800-.4h.6c.2 0 .5 0 .7.500l.9 2.200c.1.200.1.400 0 .500l-.8 1c-.1.200-.3.400-.1.700.2.300.8 1.300 1.700 2.100 1.200 1 2.100 1.400 2.400 1.500.3.200.5.100.7-.1l1-1.200c.2-.3.400-.2.700-.1l2.100 1c.3.200.5.300.6.400 0 .200 0 .800-.3 1.700z"/>');

// The site's fonts, by Google Fonts name (data-font, data-heading-font on the script tag).
function useFonts() {
  const ok = (n: string) => (/^[A-Za-z0-9 ]{2,40}$/.test(params.get(n) ?? "") ? params.get(n)! : "");
  const body = ok("font") || "Schibsted Grotesk";
  const head = ok("heading-font") || body;
  const link = el("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${[...new Set([body, head])].map((f) => `family=${f.replace(/ /g, "+")}:wght@400;600;700;800`).join("&")}&display=swap`;
  document.head.append(link);
  document.documentElement.style.setProperty("--font", `'${body}'`);
  document.documentElement.style.setProperty("--head", `'${head}'`);
}

const setTheme = (t: unknown) => (document.documentElement.dataset.theme = t === "dark" ? "dark" : "light");

// Answers may hold **bold** and "- " lists. Built from text nodes, never as HTML.
function rich(box: HTMLElement, text: string) {
  box.textContent = "";
  const dir = /[\u0600-\u06ff]/.test(text) ? "rtl" : "ltr"; // Urdu answers read right to left
  const inline = (to: HTMLElement, t: string) => {
    t.split(/(\*\*[^*]+\*\*)/).forEach((p) => to.append(/^\*\*[^*]+\*\*$/.test(p) ? el("b", "", p.slice(2, -2)) : p));
    return to;
  };
  const block = <T extends HTMLElement>(e: T) => {
    e.dir = dir;
    box.append(e);
    return e;
  };
  const lines = text.split("\n");
  let list: HTMLElement | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue; // points with empty lines between them are still one list
    if (line.startsWith("|")) {
      const rows: string[][] = [];
      for (; lines[i]?.trim().startsWith("|"); i++) {
        if (!/^[\s|:-]+$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      }
      i--;
      list = null;
      if (rows.length) block(table(rows, inline));
      continue;
    }
    const item = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (item) {
      list ??= block(el("ul"));
      list.append(inline(el("li"), item[1]));
    } else {
      list = null;
      block(inline(el("p"), line.replace(/^#+\s+(.*)$/, "**$1**")));
    }
  }
}

// Up to 3 columns fit a phone. A wider table becomes one block per row: the first cell, then "Header: value".
function table(rows: string[][], inline: (to: HTMLElement, t: string) => HTMLElement) {
  const [head, ...body] = rows;
  if (head.length > 3) {
    const wrap = el("div", "rows");
    for (const r of body) {
      const d = el("div");
      d.append(inline(el("p"), `**${(r[0] ?? "").replace(/\*/g, "")}**`), ...head.slice(1).map((h, i) => inline(el("p"), `${h}: ${r[i + 1] ?? ""}`)));
      wrap.append(d);
    }
    return wrap;
  }
  const t = el("table");
  rows.forEach((r, i) => {
    const tr = el("tr");
    head.forEach((_, c) => {
      const cell = el(i ? "td" : "th");
      if (!i) cell.scope = "col";
      tr.append(inline(cell, r[c] ?? ""));
    });
    t.append(tr);
  });
  return t;
}

function visitorId() {
  try {
    let v = localStorage.getItem("agentio_vid");
    if (!v) {
      v = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^\w-]/g, "");
      localStorage.setItem("agentio_vid", v);
    }
    return v;
  } catch {
    return "anon-" + Math.random().toString(36).slice(2);
  }
}

async function call(body: object) {
  return fetch(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY }, body: JSON.stringify({ bot_key: botKey, ...body }) });
}

function fail(text: string) {
  root.innerHTML = "";
  const box = el("div", "fail");
  box.append(el("b", "", "Chat unavailable"), el("p", "", text));
  root.append(box);
}

function hostOf(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

// The window draws at once from what is already known (the last visit, or data-name and data-welcome on the script tag),
// and the bot's settings from the server update it a moment later. A server that was idle can take seconds to answer.
const STORE = "agentio-config-" + botKey;
function known(): Config {
  const hint: Config = { name: params.get("name")?.slice(0, 80) || "Chat", welcome_message: params.get("welcome")?.slice(0, 500) || "Hi! How can I help?", color: params.get("color") ?? "", ready: true, hosts: [] };
  try {
    const last = { ...hint, ...JSON.parse(localStorage.getItem(STORE) ?? "{}") };
    return hint.color ? { ...last, color: hint.color } : last; // the site's own colour beats a remembered one
  } catch {
    return hint;
  }
}

function start() {
  setTheme(params.get("theme"));
  useFonts();
  if (!/^pk_[a-f0-9]{24}$/.test(botKey)) return fail("This chat isn't set up correctly (missing key).");
  let cfg = known();

  root.innerHTML = "";
  const head = el("header");
  const ic = el("span", "bot-ic");
  ic.innerHTML = ROBOT;
  const title = el("div", "who");
  const nameEl = el("b");
  title.append(nameEl, el("small", "", isPreview ? "Preview of the chat" : "AI assistant, replies in seconds"));
  const close = el("button", "x");
  close.type = "button";
  close.innerHTML = icon('<path d="M6 6l12 12M18 6 6 18"/>');
  close.setAttribute("aria-label", "Close chat");
  close.onclick = () => parent.postMessage({ agentio: "close" }, "*");
  head.append(ic, title);
  if (!isPreview) head.append(close);
  const log = el("div", "log");
  log.setAttribute("aria-live", "polite");
  const form = el("form");
  const input = el("input");
  input.placeholder = "Type your question…";
  input.maxLength = 1000;
  input.autocomplete = "off";
  input.setAttribute("aria-label", "Your question");
  const send = el("button", "send");
  send.setAttribute("aria-label", "Send");
  send.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
  form.append(input, send);
  const foot = el("div", "foot", "Powered by Agentio");
  root.append(head, log, form, foot);

  const add = (cls: string, text: string) => {
    const d = el("div", "m " + cls, text);
    log.append(d);
    log.scrollTop = log.scrollHeight;
    return d;
  };

  // First screen: the welcome message ("Hi! Ask me..." gives a heading and a line) and questions to start with.
  const hello = el("div", "hello");
  const helloTitle = el("h1");
  const helloText = el("p");
  hello.append(helloTitle);
  hello.insertAdjacentHTML("beforeend", '<svg class="stroke" viewBox="0 0 132 9" aria-hidden="true"><path d="M3 6C30 2.500 70 2 129 4.500"/></svg>');
  hello.append(helloText);
  const questions = (params.get("questions") ?? "").split("|").map((q) => q.trim().slice(0, 80)).filter(Boolean).slice(0, 4);
  if (questions.length) {
    const ul = el("ul", "ask");
    for (const q of questions) {
      const b = el("button", "", q);
      b.type = "button";
      b.insertAdjacentHTML("beforeend", ARROW);
      b.onclick = () => {
        input.value = q;
        form.requestSubmit();
      };
      const li = el("li");
      li.append(b);
      ul.append(li);
    }
    hello.append(ul);
  }
  log.append(hello);

  const show = () => {
    const color = /^#[0-9a-f]{6}$/i.test(cfg.color) ? cfg.color : "#1B1B20";
    document.documentElement.style.setProperty("--c", color);
    const dark = params.get("color-dark") ?? "";
    if (/^#[0-9a-f]{6}$/i.test(dark)) document.documentElement.style.setProperty("--c-dark", dark);
    parent.postMessage({ agentio: "ready", color }, "*");
    document.title = nameEl.textContent = cfg.name;
    const [, first, rest] = cfg.welcome_message.match(/^(.{2,40}?[!?.])\s+(.+)$/s) ?? [null, cfg.welcome_message, ""];
    helloTitle.textContent = first!;
    helloText.textContent = rest;
  };
  show();

  // Asked for when the visitor reaches for the chat, not on every page view. This also wakes the server for the first question.
  let asked = false;
  const refresh = async () => {
    if (asked) return;
    asked = true;
    let res: Response;
    let fresh: Config;
    try {
      res = await call({ action: "config" });
      fresh = await res.json();
    } catch {
      asked = false; // offline: a question shows its own message, and the next opening tries again
      return;
    }
    if (!res.ok) return fail(fresh.error ?? "This chat isn't available right now.");
    // Refuse to run inside a site that isn't on this bot's list (the server checks this too).
    const ancestor = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins?.[0] ?? document.referrer;
    const host = hostOf(ancestor || pageUrl);
    if (window.top !== window.self && host && !fresh.hosts.some((h) => host === h || host.endsWith("." + h))) {
      return fail("This chat isn't enabled for this website.");
    }
    cfg = fresh;
    show();
    if (!cfg.ready) add("note", "This assistant is still reading the website, so some answers may be missing.");
    try {
      localStorage.setItem(STORE, JSON.stringify({ name: cfg.name, welcome_message: cfg.welcome_message, color: cfg.color }));
    } catch { /* private mode */ }
  };

  const vid = visitorId();
  let history: Turn[] = [];
  let busy = false;
  const ready = () => (send.disabled = busy || !input.value.trim());
  input.oninput = ready;
  ready();
  const canHover = matchMedia("(hover: hover)").matches; // on phones, focusing would push the keyboard over the answer
  window.addEventListener("message", (e) => {
    if (e.source !== parent) return;
    if (e.data?.agentio === "theme") setTheme(e.data.theme);
    if (e.data?.agentio === "wake" || e.data?.agentio === "open") refresh();
    if (e.data?.agentio === "open" && canHover) input.focus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !isPreview) parent.postMessage({ agentio: "close" }, "*");
  });
  if (isPreview || window.top === window.self) refresh();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    busy = true;
    input.value = "";
    ready();
    hello.remove();
    const asked = add("me", text);
    asked.dir = "auto";
    const b = add("bot", "");
    // Keep the newest text in view, but never push the start of the answer off the top.
    const follow = () => (log.scrollTop = Math.min(log.scrollHeight, asked.offsetTop - log.offsetTop - 12));
    b.innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
    let answer = "";
    try {
      const res = await call({ action: "chat", tables: true, question: text, history, visitor_id: vid, page_url: pageUrl });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({}));
        b.textContent = err.error ?? "Something went wrong. Please try again.";
        b.classList.add("err");
      } else {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let raw = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          raw += dec.decode(value, { stream: true });
          answer = raw.split(META)[0].replace(/\n$/, "");
          if (answer) rich(b, answer);
          follow();
        }
        const i = raw.indexOf(META);
        if (i >= 0) {
          try {
            const meta = JSON.parse(raw.slice(i + META.length)) as { log_id: number | null; answered: boolean | null; sources: { url: string; title: string }[]; contact: string | null; cta?: { label: string; url: string } | null };
            const more = (meta.sources ?? []).filter((s) => s.url !== meta.cta?.url).slice(0, 2);
            if (more.length) {
              const box = el("div", "src");
              for (const s of more) {
                const a = el("a");
                a.innerHTML = icon('<path d="M7 17 17 7M9 7h8v8"/>');
                a.append(el("span", "", s.title.split(" | ")[0]));
                a.href = s.url;
                a.target = "_blank";
                a.rel = "noopener";
                box.append(a);
              }
              b.append(box);
            }
            if (meta.contact || meta.cta) {
              const row = el("div", "next");
              if (meta.contact) {
                const a = el("a", "wa");
                a.innerHTML = WHATSAPP;
                a.append("WhatsApp us");
                a.href = `https://wa.me/${meta.contact.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi, I'm interested in ${cfg.name}. I asked on your website: "${text.slice(0, 300)}"`)}`;
                row.append(a);
              }
              if (meta.cta && /^https:\/\//.test(meta.cta.url)) {
                const a = el("a", "cta", meta.cta.label);
                a.href = meta.cta.url;
                row.append(a);
              }
              row.querySelectorAll("a").forEach((a) => {
                a.target = "_blank";
                a.rel = "noopener";
              });
              b.append(row);
            }
            if (meta.log_id && meta.answered) {
              const r = el("div", "rate");
              const mk = (v: 1 | -1) => {
                const btn = el("button");
                btn.innerHTML = icon(v === 1 ? THUMB : `<g transform="rotate(180 12 12)">${THUMB}</g>`);
                btn.setAttribute("aria-label", v === 1 ? "Helpful" : "Not helpful");
                btn.onclick = async () => {
                  r.textContent = v === 1 ? "Thanks!" : "Thanks, we'll look at this.";
                  await call({ action: "rate", log_id: meta.log_id, rating: v, visitor_id: vid }).catch(() => undefined);
                };
                return btn;
              };
              r.append(mk(1), mk(-1));
              log.append(r);
            }
            follow();
          } catch {
            /* answer already shown; extras are optional */
          }
        }
        if (!answer) b.textContent = "Sorry, I couldn't answer that. Please try again.";
        history = [...history, { role: "user" as const, content: text }, { role: "assistant" as const, content: answer }].slice(-6);
      }
    } catch {
      b.textContent = "Connection problem. Please check your internet and try again.";
      b.classList.add("err");
    }
    busy = false;
    ready();
    if (canHover) input.focus();
  };
}

start();

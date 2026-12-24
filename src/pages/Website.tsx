import { useCallback, useEffect, useMemo, useState } from "react";
import { useWs, type Site } from "../lib/store";
import { api, ago, friendly, groupMisses, hostOf, n, type Answer, type Log, type Page } from "../lib/data";
import { WIDGET_ORIGIN } from "../lib/config";
import { Empty, Icons, Logo, Seg, StatusTag, Tag } from "../components/ui";

type T = "qs" | "src" | "ans" | "inst";
const SWATCHES = ["#0F5132", "#2B44D6", "#0E7C86", "#8A5A00", "#E27042", "#EE0007", "#6D28D9", "#1B1B20"];

export default function Website({ id }: { id: string }) {
  const { site, loading, reload, toast } = useWs();
  const s = site(id);
  const [tab, setTab] = useState<T>("qs");
  const [frameKey, setFrameKey] = useState(0);

  if (!s) {
    return (
      <div className="wrap hero">
        <h1>{loading ? "Loading…" : "Website not found"}</h1>
        {!loading && <p className="sub">It may have been removed, or it belongs to another account.</p>}
        <div style={{ marginTop: 24 }}><a className="btn" href="#/websites">All websites</a></div>
      </div>
    );
  }

  async function recrawl() {
    try {
      const r = await api.crawl(s!.id);
      toast(r.resumed ? "Already reading. Picked up where it left off." : `Reading ${hostOf(s!.site_url)} again.`);
      await reload();
    } catch (e) {
      toast(friendly(e));
    }
  }

  return (
    <section className="fog">
      <div className="wrap">
        <a className="crumb" href="#/websites">{Icons.back}All websites</a>
        <div className="chead">
          <div className="who">
            <Logo s={s} size={64} />
            <div>
              <h1 style={{ fontSize: "clamp(30px,4vw,42px)" }}>{s.name}</h1>
              <div className="facts">
                <a href={s.site_url} target="_blank" rel="noopener noreferrer" className="host">{hostOf(s.site_url)} {Icons.link}</a>
                <StatusTag s={s} />
                <span><b>{n(s.usage.questions)}</b> questions this week</span>
                <span><b>{s.usage.questions ? Math.round((s.usage.answered / s.usage.questions) * 100) + "%" : "–"}</b> answered</span>
                <span><b>{n(s.usage.visitors)}</b> visitors</span>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <a className="btn line" href={s.site_url} target="_blank" rel="noopener noreferrer">Open site</a>
            <button className="btn" onClick={recrawl} disabled={s.health === "reading"}>{s.health === "reading" ? "Reading…" : "Re-read site"}</button>
          </div>
        </div>
        <div style={{ marginTop: 32 }}>
          <Seg label="Website sections" value={tab} onChange={setTab} options={[["qs", s.waiting ? `Waiting (${s.waiting})` : "Waiting"], ["src", "Pages"], ["ans", "Your answers"], ["inst", "Install"]]} />
        </div>
        <div className="cgrid" style={{ marginTop: 20 }}>
          <div>
            {tab === "qs" && <Waiting s={s} />}
            {tab === "src" && <Pages s={s} />}
            {tab === "ans" && <Answers s={s} />}
            {tab === "inst" && <Install s={s} />}
          </div>
          <aside className="pane" aria-label="Live widget">
            <div className="phone" style={{ position: "relative", overflow: "hidden" }}>
              <span className="archmini" aria-hidden="true"><i style={{ inset: 0 }} /><i style={{ inset: 16, opacity: 0.8 }} /><i style={{ inset: 32, opacity: 0.6 }} /></span>
              <div className="ph" style={{ marginBottom: 12, position: "relative" }}>
                <span style={{ fontWeight: 600, color: "var(--ink)" }}>Live preview</span>
                <button className="btn line sm" onClick={() => setFrameKey((k) => k + 1)}>Restart</button>
              </div>
              <iframe
                key={frameKey + s.color + s.welcome_message + s.name}
                className="wframe"
                title={`${s.name} chat preview`}
                src={`/widget.html?key=${encodeURIComponent(s.public_key)}&page=${encodeURIComponent(location.origin + "/")}&preview=1`}
              />
            </div>
            <SettingsForm s={s} onSaved={() => setFrameKey((k) => k + 1)} />
          </aside>
        </div>
      </div>
      <div style={{ height: 110 }} />
    </section>
  );
}

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setErr(null);
    try {
      setData(await fn());
    } catch (e) {
      setErr(friendly(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    load();
  }, [load]);
  return { data, err, load };
}

function Waiting({ s }: { s: Site }) {
  const { reload, toast } = useWs();
  const { data: logs, err, load } = useLoad<Log[]>(() => api.logs({ botId: s.id, filter: "missed", limit: 300 }), [s.id]);
  const groups = useMemo(() => groupMisses(logs ?? []), [logs]);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(g: (typeof groups)[number]) {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.saveAnswer(s.id, g.question, text, g.ids);
      setOpen(null);
      setText("");
      toast("Saved. The bot uses this answer now.");
      await Promise.all([load(), reload()]);
    } catch (e) {
      toast(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  async function skip(g: (typeof groups)[number]) {
    try {
      await api.resolveLogs(g.ids);
      await Promise.all([load(), reload()]);
      toast("Marked not relevant", async () => {
        await api.resolveLogs(g.ids, false).catch(() => undefined);
        await Promise.all([load(), reload()]);
      });
    } catch (e) {
      toast(friendly(e));
    }
  }

  return (
    <div className="panel">
      <div className="ph"><h3>Questions the bot couldn't answer</h3><span>{groups.length ? `${groups.length} waiting, most asked first` : ""}</span></div>
      {err && <div className="errbox">{err}</div>}
      {!logs && !err && <div className="done">Loading…</div>}
      {logs && !groups.length && <div className="done">Nothing waiting. Every question was answered from the site.</div>}
      {groups.map((g) => {
        const k = g.question;
        const isOpen = open === k;
        return (
          <div className={"q" + (isOpen ? " open" : "")} key={k}>
            <div className="row">
              <div className="t">
                <Tag kind={g.count > 5 ? "peach" : "olive"}>Asked {g.count}×</Tag>
                <b>{g.question}</b>
                <small>Last asked {ago(g.last)}</small>
              </div>
              {!isOpen && <button className="btn sm" onClick={() => { setOpen(k); setText(""); }}>Answer</button>}
            </div>
            {isOpen && (
              <form style={{ display: "flex" }} onSubmit={(e) => { e.preventDefault(); save(g); }}>
                <textarea className="in" autoFocus placeholder="Write it the way you'd tell the customer. The bot will use it from now on." value={text} onChange={(e) => setText(e.target.value)} aria-label="Answer" maxLength={4000} />
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn sm" disabled={busy || !text.trim()}>{busy ? "Saving…" : "Save answer"}</button>
                  <button className="btn line sm" type="button" onClick={() => setOpen(null)}>Cancel</button>
                  <button className="btn line sm" type="button" style={{ marginLeft: "auto" }} onClick={() => skip(g)}>Not relevant</button>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Pages({ s }: { s: Site }) {
  const { data: pages, err } = useLoad<Page[]>(() => api.pages(s.id), [s.id, s.pages.done, s.pages.failed]);
  const bad = (pages ?? []).filter((p) => p.status === "error" || p.status === "skipped");
  return (
    <div className="panel">
      <div className="ph"><h3>Pages the bot reads</h3><span>{n(s.pages.done)} read{s.pages.pending ? ` · ${s.pages.pending} to go` : ""}{bad.length ? ` · ${bad.length} not read` : ""} · limit {s.page_limit}</span></div>
      {err && <div className="errbox">{err}</div>}
      {bad.length > 0 && (
        <div className="callout" style={{ marginBottom: 16 }}>
          <b>Why {bad.length} page{bad.length > 1 ? "s were" : " was"} not read:</b> most load their text with JavaScript, block bots, or aren't web pages. Ask the client for a sitemap, or write the missing answers in Your answers.
        </div>
      )}
      {!pages && !err && <div className="done">Loading…</div>}
      {pages && !pages.length && <Empty title="No pages yet">Press Re-read site to read {hostOf(s.site_url)}.</Empty>}
      {pages && pages.length > 0 && (
        <ul className="srcl">
          {pages.map((p) => (
            <li key={p.id}>
              <a className="path" href={p.url} target="_blank" rel="noopener noreferrer" title={p.title ?? p.url}>{p.url.replace(/^https?:\/\/[^/]+/, "") || "/"}</a>
              {p.status === "done" ? <Tag kind="live">Read</Tag> : p.status === "error" ? <Tag kind="err">Failed</Tag> : p.status === "skipped" ? <Tag kind="warn">Skipped</Tag> : <Tag kind="olive">Waiting</Tag>}
              <span className="u" title={p.error ?? ""}>{p.error ? p.error.slice(0, 36) : ago(p.last_crawled_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Answers({ s }: { s: Site }) {
  const { toast } = useWs();
  const { data, err, load } = useLoad<Answer[]>(() => api.answers(s.id), [s.id]);
  const [q, setQ] = useState("");
  const [a, setA] = useState("");
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim() || !a.trim()) return toast("Write both the question and the answer.");
    try {
      await api.saveAnswer(s.id, q, a);
      setQ("");
      setA("");
      toast("Added. The bot uses it now.");
      load();
    } catch (e2) {
      toast(friendly(e2));
    }
  }
  return (
    <div className="panel">
      <div className="ph"><h3>Your answers</h3><span>Used before the site's pages when a visitor asks something similar</span></div>
      {err && <div className="errbox">{err}</div>}
      <form className="q" style={{ display: "flex", flexDirection: "column", gap: 8 }} onSubmit={add}>
        <input className="in" placeholder="Question, e.g. Do you deliver to Gilgit?" value={q} onChange={(e) => setQ(e.target.value)} maxLength={1000} aria-label="Question" />
        <textarea className="in" placeholder="Answer" value={a} onChange={(e) => setA(e.target.value)} maxLength={4000} aria-label="Answer" />
        <div><button className="btn sm">Add answer</button></div>
      </form>
      {data && !data.length && <div className="done">No answers yet. Answering a waiting question adds one here.</div>}
      {(data ?? []).map((x) => (
        <div className="q" key={x.id}>
          <div className="row">
            <div className="t">
              <b style={{ marginTop: 0 }}>{x.question}</b>
              {edit?.id === x.id ? (
                <textarea className="in" style={{ marginTop: 8 }} value={edit.text} onChange={(e) => setEdit({ id: x.id, text: e.target.value })} maxLength={4000} />
              ) : (
                <small style={{ whiteSpace: "pre-wrap", color: "var(--text)", fontSize: 14 }}>{x.answer}</small>
              )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {edit?.id === x.id ? (
                <button className="btn sm" onClick={async () => { try { await api.updateAnswer(x.id, edit.text); setEdit(null); load(); toast("Updated"); } catch (e) { toast(friendly(e)); } }}>Save</button>
              ) : (
                <button className="btn line sm" onClick={() => setEdit({ id: x.id, text: x.answer })}>Edit</button>
              )}
              <button className="btn line sm" onClick={async () => { if (!confirm("Delete this answer?")) return; try { await api.deleteAnswer(x.id); load(); toast("Deleted"); } catch (e) { toast(friendly(e)); } }}>Delete</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Install({ s }: { s: Site }) {
  const { toast } = useWs();
  const snippet = `<script src="${WIDGET_ORIGIN}/widget.js"\n        data-bot="${s.public_key}" data-color="${s.color}" async></script>`;
  return (
    <div className="panel">
      <div className="ph"><h3>Put the bot on {hostOf(s.site_url)}</h3><span>Before &lt;/body&gt; on every page</span></div>
      <div className="code">
        <pre>{snippet}</pre>
        <button className="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(snippet); toast("Copied"); } catch { toast("Select the code to copy it"); } }}>Copy</button>
      </div>
      <div className="steps">
        <div><b>Step 1</b>Send this to the client's developer, or paste it in Shopify under Theme → Edit code, or WordPress with a header and footer plugin.</div>
        <div><b>Step 2</b>The chat bubble shows bottom right. It only works on {[hostOf(s.site_url), ...s.allowed_domains].join(", ")}.</div>
        <div><b>Step 3</b>Ask it one real question on their site to check it answers from their pages.</div>
      </div>
      <p style={{ fontSize: 13, color: "var(--mut)", marginTop: 16 }}>This key ({s.public_key}) only identifies this website's bot. It can't read your data, and other websites can't use it.</p>
    </div>
  );
}

function SettingsForm({ s, onSaved }: { s: Site; onSaved: () => void }) {
  const { reload, toast } = useWs();
  const [v, setV] = useState({ name: s.name, welcome_message: s.welcome_message, color: s.color, miss_mode: s.miss_mode, contact: s.contact ?? "", domains: s.allowed_domains.join(", "), daily: String(s.daily_message_limit) });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [del, setDel] = useState("");
  useEffect(() => {
    setV({ name: s.name, welcome_message: s.welcome_message, color: s.color, miss_mode: s.miss_mode, contact: s.contact ?? "", domains: s.allowed_domains.join(", "), daily: String(s.daily_message_limit) });
  }, [s.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const domains = v.domains.split(/[,\s]+/).map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "")).filter(Boolean);
    const daily = Number(v.daily);
    if (!Number.isInteger(daily) || daily < 1 || daily > 5000) return setErr("Daily limit must be a whole number from 1 to 5,000.");
    if (v.miss_mode === "whatsapp" && !v.contact.trim()) return setErr("Add the client's WhatsApp number for this option.");
    setBusy(true);
    try {
      await api.updateBot(s.id, { name: v.name.trim(), welcome_message: v.welcome_message.trim(), color: v.color, miss_mode: v.miss_mode, contact: v.contact.trim() || null, allowed_domains: [...new Set(domains)], daily_message_limit: daily });
      await reload();
      onSaved();
      toast(`Saved for ${v.name}`);
    } catch (e2) {
      setErr(friendly(e2));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    try {
      await api.deleteBot(s.id);
      await reload();
      location.hash = "#/websites";
    } catch (e) {
      toast(friendly(e));
    }
  }

  return (
    <form className="wset" onSubmit={save}>
      <label className="f">Name<input className="in" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={80} /></label>
      <label className="f">Welcome message<textarea className="in" value={v.welcome_message} onChange={(e) => setV({ ...v, welcome_message: e.target.value })} maxLength={500} /></label>
      <div className="f" style={{ fontSize: 13, fontWeight: 600, display: "flex", flexDirection: "column", gap: 8 }}>
        Brand colour
        <div className="sws" role="radiogroup" aria-label="Brand colour">
          {SWATCHES.map((c) => <button type="button" key={c} className="sw" role="radio" aria-checked={c.toLowerCase() === v.color.toLowerCase()} aria-label={c} style={{ background: c }} onClick={() => setV({ ...v, color: c })} />)}
          <input type="color" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value })} aria-label="Custom colour" className="sw" style={{ padding: 0, border: "1px solid var(--line)" }} />
        </div>
      </div>
      <label className="f">If it can't answer
        <select className="in" value={v.miss_mode} onChange={(e) => setV({ ...v, miss_mode: e.target.value as Site["miss_mode"] })}>
          <option value="say">Say so and send the question to me</option>
          <option value="lead">Ask for the visitor's email or phone</option>
          <option value="whatsapp">Offer the client's WhatsApp</option>
        </select>
      </label>
      {v.miss_mode === "whatsapp" && <label className="f">Client's WhatsApp number<input className="in" value={v.contact} onChange={(e) => setV({ ...v, contact: e.target.value })} placeholder="+92 300 1234567" maxLength={200} /></label>}
      <label className="f">Also allow these domains<input className="in" value={v.domains} onChange={(e) => setV({ ...v, domains: e.target.value })} placeholder="shop.client.com, client.pk" /></label>
      <label className="f">Questions per day (limit)<input className="in" value={v.daily} onChange={(e) => setV({ ...v, daily: e.target.value })} inputMode="numeric" /></label>
      {err && <div className="errbox">{err}</div>}
      <div><button className="btn" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button></div>
      <details className="danger">
        <summary>Remove this website</summary>
        <p>Deletes its pages, answers and conversations. The snippet stops working. Type <b>{s.name}</b> to confirm.</p>
        <input className="in" value={del} onChange={(e) => setDel(e.target.value)} aria-label="Type the name to confirm" />
        <button type="button" className="btn red sm" style={{ marginTop: 8 }} disabled={del.trim() !== s.name.trim()} onClick={remove}>Remove {s.name}</button>
      </details>
    </form>
  );
}

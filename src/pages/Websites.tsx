import { useEffect, useRef, useState } from "react";
import { useWs, type Site } from "../lib/store";
import { api, friendly, hostOf, n, ago } from "../lib/data";
import { AV, Empty, Icons, Logo, Seg, StatusTag, initials } from "../components/ui";

type F = "" | "need" | "ok";

export default function Websites() {
  const { sites, loading } = useWs();
  const [f, setF] = useState<F>("");
  const [q, setQ] = useState("");
  const addRef = useRef<HTMLDivElement>(null);
  const wantsAdd = location.hash.includes("add");

  useEffect(() => {
    if (wantsAdd) setTimeout(() => {
      addRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      addRef.current?.querySelector("input")?.focus({ preventScroll: true });
    }, 80);
  }, [wantsAdd]);
  useEffect(() => {
    const on = () => { setF(""); setQ(""); setTimeout(() => addRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 80); };
    addEventListener("agentio:add", on);
    return () => removeEventListener("agentio:add", on);
  }, []);

  const needs = (s: Site) => s.waiting > 0 || s.health === "failed" || s.health === "new" || s.pages.failed > 0;
  const list = sites
    .filter((s) => (f === "need" ? needs(s) : f === "ok" ? !needs(s) : true))
    .filter((s) => !q || (s.name + " " + s.site_url).toLowerCase().includes(q.toLowerCase()));

  return (
    <section className="fog">
      <div className="wrap">
        <div className="hero" style={{ paddingBottom: 30 }}>
          <h1>Websites</h1>
          <p className="sub">Every website your chatbot runs on. Each one has its own pages, answers, limits and key.</p>
        </div>
        <div className="section-h" style={{ marginTop: 0 }}>
          <Seg label="Filter websites" value={f} onChange={setF} options={[["", `All (${sites.length})`], ["need", `Needs you (${sites.filter(needs).length})`], ["ok", "All good"]]} />
          <input className="in" style={{ maxWidth: 280 }} placeholder="Search websites" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search websites" />
        </div>
        {loading && !sites.length ? (
          <div className="cards">{[0, 1].map((i) => <div key={i} className="cc skeleton" style={{ height: 300 }} />)}</div>
        ) : (
          <div className="cards">
            {list.map((s) => <SiteCard key={s.id} s={s} />)}
            {!f && !q && <AddCard boxRef={addRef} />}
            {!list.length && (f || q) && <Empty title="No websites match">Try another filter.</Empty>}
          </div>
        )}
      </div>
      <div style={{ height: 110 }} />
    </section>
  );
}

function SiteCard({ s }: { s: Site }) {
  const reading = s.health === "reading";
  const pct = s.job?.pages_found ? Math.round((s.job.pages_done / s.job.pages_found) * 100) : 5;
  return (
    <a className="cc" href={`#/websites/${s.id}`}>
      <div className="top">
        <Logo s={s} />
        <div className="nm">
          <b>{s.name}</b>
          <span className="sitelink" role="link" tabIndex={0} onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.open(s.site_url, "_blank", "noopener"); }}>
            {hostOf(s.site_url)} {Icons.link}
          </span>
        </div>
        <StatusTag s={s} />
      </div>
      <div className="stage">
        {reading ? (
          <div style={{ margin: "auto 0", display: "flex", flexDirection: "column", gap: 10 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Reading {hostOf(s.site_url)}…</span>
            <div className="prog"><i style={{ width: pct + "%" }} /></div>
            <span style={{ fontSize: 13, color: "var(--mut)" }}>{s.job ? `${s.job.pages_done} of ${s.job.pages_found || "?"} pages.` : "Starting."} The bot answers from what's read so far.</span>
          </div>
        ) : s.recent.length ? (
          <>
            {[...new Map(s.recent.map((l) => [l.question.trim().toLowerCase(), l])).values()].slice(0, 2).reverse().map((l, i) => (
              <div className="bub" key={l.id}><span className="av" style={{ background: AV[i % 5] }}>{initials(l.visitor_id ?? "V").slice(0, 1)}</span><p>{l.question}</p></div>
            ))}
            {s.recent[0].answered && s.recent[0].answer ? (
              <div className="bub bot"><span className="av" style={{ background: s.color, color: "#fff" }}>{Icons.chat}</span><p style={{ background: s.color }}>{s.recent[0].answer.slice(0, 80)}{s.recent[0].answer.length > 80 ? "…" : ""}</p></div>
            ) : s.recent[0].answered === false ? (
              <div className="callout"><b>Not answered.</b> The site has nothing on this. Answer it once on the website page.</div>
            ) : null}
          </>
        ) : s.health === "failed" || (s.pages.failed > 0 && s.pages.done === 0) ? (
          <div className="callout" style={{ margin: "auto 0" }}><b>The site couldn't be read.</b> {s.job?.error ?? "Its pages may need JavaScript."} Open it to see which pages failed.</div>
        ) : (
          <div style={{ margin: "auto", color: "var(--mut)", fontSize: 14, textAlign: "center" }}>No questions yet. Put the snippet on {hostOf(s.site_url)} to go live.</div>
        )}
      </div>
      <div className="foot">
        <span><b>{n(s.pages.done)}</b> pages</span>
        <span><b>{n(s.usage.questions)}</b> questions, 7 days</span>
        <span><b>{s.usage.questions ? Math.round((s.usage.answered / s.usage.questions) * 100) + "%" : "–"}</b> answered</span>
        {s.waiting > 0 && <span className="tag t-peach">{s.waiting} waiting</span>}
        <span className="go" title={s.usage.last_question_at ?? ""}>{s.usage.last_question_at ? ago(s.usage.last_question_at) : "Open"} →</span>
      </div>
    </a>
  );
}

function AddCard({ boxRef }: { boxRef: React.RefObject<HTMLDivElement | null> }) {
  const { reload, toast } = useWs();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!name.trim()) return setErr("Give the website a name, like the client's business.");
    if (!url.trim()) return setErr("Paste the website address.");
    setBusy(true);
    try {
      const bot = await api.addBot(name, url);
      toast(`Reading ${hostOf(bot.site_url)}. This takes a few minutes.`);
      setName("");
      setUrl("");
      await reload();
      location.hash = `#/websites/${bot.id}`;
    } catch (e2) {
      setErr(/Invalid URL|doesn't look/.test(String(e2)) ? "That doesn't look like a website address. Try something like shop.com" : friendly(e2));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="add" ref={boxRef}>
      <span className="plus">+</span>
      <h3>Add a website</h3>
      <p>Paste the client's website. Agentio reads every page and the bot is ready in a few minutes.</p>
      <form onSubmit={submit} noValidate>
        <input className="in" placeholder="Client or business name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" maxLength={80} />
        <input className="in" placeholder="their-site.com" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Website address" inputMode="url" />
        {err && <div className="errbox">{err}</div>}
        <button className="btn" disabled={busy}>{busy ? "Adding…" : "Start reading the site"}</button>
      </form>
    </div>
  );
}

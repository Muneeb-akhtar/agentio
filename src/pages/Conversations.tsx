import { useEffect, useState } from "react";
import { useWs } from "../lib/store";
import { api, ago, friendly, type Log } from "../lib/data";
import { Empty, Icons, Seg, Tag } from "../components/ui";

type F = "" | "missed" | "down";

export default function Conversations() {
  const { sites, site, toast, reload } = useWs();
  const [f, setF] = useState<F>(location.hash.includes("missed") ? "missed" : "");
  const [bot, setBot] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Log[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cur, setCur] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setErr(null);
      try {
        const r = await api.logs({ botId: bot || undefined, filter: f, q: q.trim() || undefined, limit: 200 });
        if (!live) return;
        setRows(r);
        setCur((c) => (r.some((x) => x.id === c) ? c : r[0]?.id ?? null));
      } catch (e) {
        if (live) setErr(friendly(e));
      }
    }, q ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [f, bot, q]);

  // The header's Inbox button also works when this page is already open.
  useEffect(() => {
    const on = () => { setF("missed"); setBot(""); setQ(""); };
    addEventListener("agentio:inbox", on);
    return () => removeEventListener("agentio:inbox", on);
  }, []);

  const c = rows?.find((r) => r.id === cur);
  const cs = c ? site(c.bot_id) : undefined;

  async function resolve(id: number, v: boolean) {
    try {
      await api.resolveLogs([id], v);
      setRows((r) => (r ?? []).map((x) => (x.id === id ? { ...x, resolved: v } : x)).filter((x) => !(f === "missed" && v && x.id === id)));
      reload();
      toast(v ? "Marked as handled" : "Moved back to waiting");
    } catch (e) {
      toast(friendly(e));
    }
  }

  return (
    <section className="fog">
      <div className="wrap">
        <div className="hero" style={{ paddingBottom: 28 }}><h1>Conversations</h1><p className="sub">What visitors asked, across every website.</p></div>
        <div className="conv-tools">
          <Seg label="Status" value={f} onChange={setF} options={[["", "All"], ["missed", "Not answered"], ["down", "Rated unhelpful"]]} />
          <select className="in" value={bot} onChange={(e) => setBot(e.target.value)} aria-label="Website">
            <option value="">All websites</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input className="in" placeholder="Search questions" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search conversations" />
        </div>
        {err && <div className="errbox" style={{ marginTop: 20 }}>{err}</div>}
        <div className="inbox hot">
          <div className="list">
            {!rows && !err && <div className="done">Loading…</div>}
            {rows && !rows.length && <Empty title="Nothing here">{f || bot || q ? "No conversations match these filters." : "When visitors use a bot, their questions show up here."}</Empty>}
            {(rows ?? []).map((r) => {
              const s = site(r.bot_id);
              return (
                <button key={r.id} className="it" aria-current={r.id === cur} onClick={() => setCur(r.id)}>
                  <div className="l1"><span><i className="dot" style={{ background: s?.color ?? "#999" }} />{s?.name ?? "Removed website"}</span><span>{ago(r.created_at)}</span></div>
                  <b>{r.question}</b>
                  <p>
                    {r.answered === false && !r.resolved && <span className="tag t-err" style={{ marginRight: 6 }}>Not answered</span>}
                    {r.resolved && <span className="tag t-olive" style={{ marginRight: 6 }}>Handled</span>}
                    {r.rating === -1 && <span className="tag t-warn" style={{ marginRight: 6 }}>Unhelpful</span>}
                    {r.answer ?? "No reply saved"}
                  </p>
                </button>
              );
            })}
          </div>
          <div className="thread">
            {c ? (
              <>
                <div className="trh">
                  <h3>{c.question}</h3>
                  <div className="facts" style={{ fontSize: 13.5 }}>
                    <span>{cs?.name ?? "Removed website"}</span>
                    {c.page_url && <a className="host" href={c.page_url} target="_blank" rel="noopener noreferrer">{c.page_url.replace(/^https?:\/\//, "").slice(0, 50)} {Icons.link}</a>}
                    <span>{new Date(c.created_at).toLocaleString()}</span>
                    {c.answered === false ? (c.resolved ? <Tag kind="olive">Handled</Tag> : <Tag kind="err">Not answered</Tag>) : c.answered ? <Tag kind="live">Answered</Tag> : <Tag kind="warn">No reply</Tag>}
                    {c.rating === 1 && <Tag kind="live">Rated helpful</Tag>}
                    {c.rating === -1 && <Tag kind="warn">Rated unhelpful</Tag>}
                  </div>
                </div>
                <div className="tr">
                  <div className="m um" style={{ background: cs?.color ?? "#1B1B20" }}>{c.question}</div>
                  <div className="m bm" style={{ whiteSpace: "pre-wrap" }}>
                    {c.answer ?? "No reply was saved for this question."}
                    {c.sources?.length > 0 && (
                      <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                        {c.sources.map((x) => <a key={x.url} className="from" href={x.url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>{Icons.spark}{x.title.slice(0, 60)}</a>)}
                      </div>
                    )}
                  </div>
                </div>
                {(c.answered === false || c.rating === -1) && (
                  <div className="trf">
                    <div className="callout" style={{ flex: 1, minWidth: 220 }}>
                      {c.answered === false ? "The site has no page about this." : "The visitor said this answer didn't help."} Write the answer once and the bot uses it from then on.
                    </div>
                    <a className="btn" href={`#/websites/${c.bot_id}`}>Answer on {cs?.name ?? "the website"}'s page</a>
                    {c.answered === false && <button className="btn line" onClick={() => resolve(c.id, !c.resolved)}>{c.resolved ? "Move back to waiting" : "Mark handled"}</button>}
                  </div>
                )}
              </>
            ) : (
              <Empty title="Pick a conversation">Its question and answer show here.</Empty>
            )}
          </div>
        </div>
      </div>
      <div style={{ height: 110 }} />
    </section>
  );
}

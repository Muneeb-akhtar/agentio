import { useState } from "react";
import { useWs } from "../lib/store";
import { api, friendly, type groupMisses, n } from "../lib/data";
import { Icons } from "../components/ui";
import { UsageBoard } from "../components/Usage";

const RINGS = ["#FDD761", "#FED866", "#FEDC74", "#FEE08A", "#FEE394", "#FEE7A5"];

export default function Home() {
  const { sites, logs, misses, loading, reload, toast } = useWs();
  const waiting = sites.reduce((t, s) => t + s.waiting, 0);
  const q7 = sites.reduce((t, s) => t + s.usage.questions, 0);
  const a7 = sites.reduce((t, s) => t + s.usage.answered, 0);
  const visitors = sites.reduce((t, s) => t + s.usage.visitors, 0);
  const live = sites.filter((s) => s.health === "live").length;
  const topWait = [...sites].sort((a, b) => b.waiting - a.waiting)[0];
  const h = new Date().getHours();
  const hello = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const lastGood = logs.find((l) => l.answered);
  const lastSite = lastGood ? sites.find((s) => s.id === lastGood.bot_id) : undefined;
  const top = misses[0];
  const topSite = top ? sites.find((s) => s.id === top.bot_id) : undefined;

  const lede = !sites.length
    ? "Add your first client's website. Agentio reads it and gives you a chatbot to put on it."
    : `${live} of ${sites.length} bots are live. ${waiting ? `${waiting} question${waiting > 1 ? "s are" : " is"} waiting for your answer${topWait?.waiting && sites.filter((x) => x.waiting).length > 1 ? `, ${topWait.waiting} of them on ${topWait.name}` : ""}.` : "Nothing is waiting for you."}`;

  return (
    <section>
      <div className="wrap hero" style={{ paddingBottom: 24 }}>
        <h1>{hello}.<br />{!sites.length ? "Let's add a client." : waiting ? "Your bots need you." : "Your bots are on it."}</h1>
        <p className="sub">{loading ? "Loading your websites…" : lede}</p>
        <div style={{ marginTop: 28 }}>
          {!sites.length ? (
            <a className="btn red lg" href="#/websites?add" style={{ minWidth: 260 }}>Add your first website</a>
          ) : waiting && topWait ? (
            <a className="btn red lg" href={`#/websites/${topWait.id}`} style={{ minWidth: 260 }}>Answer {waiting} waiting question{waiting > 1 ? "s" : ""}</a>
          ) : (
            <a className="btn red lg" href="#/conversations" style={{ minWidth: 260 }}>See conversations</a>
          )}
        </div>
        <div className="checks"><span>Free AI and hosting</span><span>Each website's data kept separate</span></div>
      </div>

      <div className="vis" aria-hidden="true">
        <div className="glow"></div>
        <div className="arch">{RINGS.map((c, k) => <i key={k} style={{ left: k * 17, right: k * 17, height: 330 - k * 17, borderColor: c, opacity: 1 - k * 0.05 }} />)}</div>
        {top && (
          <div className="fb l">
            <span className="av" style={{ background: "#F7D4C7" }}>?</span>
            <div><p>{top.question}</p><div className="callout" style={{ marginTop: 10 }}><b>Asked {top.count}×</b> on {topSite?.name ?? "a site"}. Only you can answer it.</div></div>
          </div>
        )}
        {lastGood && lastSite && (
          <div className="fb r">
            <div><p>{(lastGood.answer ?? "").slice(0, 90)}{(lastGood.answer ?? "").length > 90 ? "…" : ""}</p><span className="from" style={{ background: "#fff", boxShadow: "var(--sh)", marginTop: 8 }}>{Icons.spark}{lastSite.name} bot</span></div>
            <span className="av" style={{ background: lastSite.color, color: "#fff" }}>{Icons.chat}</span>
          </div>
        )}
        <div className="hchat">
          <div className="whd" style={{ background: lastSite?.color ?? "#1B1B20" }}>
            <span className="ic">{Icons.chat}</span>
            <div><b>{lastSite?.name ?? "Your client's bot"}</b><small>{lastSite ? "Latest answered question" : "Answers from the client's own pages"}</small></div>
          </div>
          <div className="msgs">
            <div className="m um" style={{ background: lastSite?.color ?? "#1B1B20" }}>{lastGood?.question ?? "Do you deliver to Lahore?"}</div>
            <div className="m bm">
              {lastGood ? (lastGood.answer ?? "").slice(0, 140) + ((lastGood.answer ?? "").length > 140 ? "…" : "") : "Yes, Lahore takes 2 to 3 working days."}
              <br /><span className="from">{Icons.spark}{lastGood?.sources?.[0] ? `From ${lastGood.sources[0].title}` : "From the site's pages"}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="strip">
        <div className="wrap">
          <div className="s">{Icons.bot}<span><b>{sites.length}</b> website{sites.length === 1 ? "" : "s"}</span></div>
          <div className="s">{Icons.chat}<span><b>{n(q7)}</b> questions this week</span></div>
          <div className="s">{Icons.check}<span><b>{q7 ? Math.round((a7 / q7) * 100) + "%" : "–"}</b> answered from client sites</span></div>
          <div className="s">{Icons.wait}<span><b>{waiting}</b> waiting for you</span></div>
          <div className="s">{Icons.users}<span><b>{n(visitors)}</b> visitors</span></div>
        </div>
      </div>

      <div className="wrap">
        <UsageBoard />

        <div className="centerh">
          <h2 style={{ fontSize: "clamp(30px,3.6vw,40px)" }}>The hard questions come to you</h2>
          <p>When a bot can't find the answer on the client's site, it says so and passes the question here. Answer once, and it uses your answer from then on.</p>
        </div>
        {top && topSite ? <Handover key={top.question + top.bot_id} q={top} siteName={topSite.name} color={topSite.color} onDone={reload} toast={toast} waiting={waiting} /> : (
          <div className="hand" style={{ height: 220 }}>
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#fff", textAlign: "center", padding: 24 }}>
              <div><div className="big" style={{ fontSize: 44, fontWeight: 600 }}>All clear</div><div style={{ fontSize: 16, marginTop: 6 }}>No unanswered questions right now.</div></div>
            </div>
          </div>
        )}

        <div className="centerh"><h2 style={{ fontSize: "clamp(30px,3.6vw,40px)" }}>A new client, live in minutes</h2><p>The same three steps every time, for any website.</p></div>
        <div className="ruler" aria-hidden="true"><span className="g g1" style={{ left: "8%" }} /><span className="g g2" style={{ left: "41.5%" }} /><span className="g g3" style={{ left: "75%" }} /></div>
        <div className="stepsx">
          <div><span className="n">Step 1</span><b>Paste their website</b><p>Agentio reads every public page (up to the page limit) and keeps it separate from every other client.</p></div>
          <div><span className="n">Step 2</span><b>Test it like a customer</b><p>Ask real questions in the live preview. Anything it can't answer lands in Waiting.</p></div>
          <div><span className="n">Step 3</span><b>Send the snippet</b><p>One line before &lt;/body&gt;. It only works on the domains you allow.</p></div>
        </div>
        <div className="cta">
          <h2>Add your next client. It's live before your tea gets cold.</h2>
          <div style={{ marginTop: 26 }}><a className="btn red lg" href="#/websites?add" style={{ minWidth: 260 }}>Add website</a></div>
          <div className="checks"><span>Free Gemini and Supabase</span><span>Works on any website</span></div>
        </div>
      </div>
    </section>
  );
}

function Handover({ q, siteName, color, onDone, toast, waiting }: { q: ReturnType<typeof groupMisses>[number]; siteName: string; color: string; onDone: () => Promise<void>; toast: (t: string) => void; waiting: number }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.saveAnswer(q.bot_id, q.question, text, q.ids);
      toast(`Saved. ${siteName}'s bot uses this answer now.`);
      await onDone();
    } catch (err) {
      toast(friendly(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="hand">
      <div className="side l"><span className="big">{waiting}</span><small>question{waiting === 1 ? "" : "s"} waiting across your websites right now</small></div>
      <form className="phonecard" onSubmit={save}>
        <div className="m um" style={{ background: color }}>{q.question}</div>
        <div className="m bm">I couldn't find that on this site, so I won't guess. I've passed your question to the team.</div>
        <div className="sys">{Icons.check} Sent to you · asked {q.count}×</div>
        <textarea className="in" placeholder={`Write the answer for ${siteName}'s visitors…`} value={text} onChange={(e) => setText(e.target.value)} aria-label="Your answer" style={{ minHeight: 90 }} />
        <button className="btn" disabled={busy || !text.trim()}>{busy ? "Saving…" : "Save answer"}</button>
        <a className="sys" href={`#/websites/${q.bot_id}`} style={{ textDecoration: "underline" }}>See all of {siteName}'s waiting questions</a>
      </form>
      <div className="side r"><div className="callout"><b>Answer once.</b> The bot uses your answer for this question, and similar ones, from now on.</div></div>
    </div>
  );
}

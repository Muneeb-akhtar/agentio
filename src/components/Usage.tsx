import { useEffect, useMemo, useState } from "react";
import { api, friendly, hostOf, n, type Usage } from "../lib/data";
import { useWs } from "../lib/store";
import { Empty, Icons, Logo, Seg } from "./ui";

/** Ranking of websites by how much their visitors use the chatbot, plus a 14-day stacked chart. */
export function UsageBoard() {
  const { sites, daily } = useWs();
  const [days, setDays] = useState<"7" | "30">("7");
  const [usage, setUsage] = useState<Usage[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setErr(null);
    api.usage(Number(days)).then((u) => live && setUsage(u)).catch((e) => live && setErr(friendly(e)));
    return () => {
      live = false;
    };
  }, [days, sites.length]);

  const rows = useMemo(() => {
    const u = usage ?? sites.map((s) => s.usage);
    const list = sites.map((s) => {
      const x = u.find((r) => r.bot_id === s.id);
      const q = Number(x?.questions ?? 0), prev = Number(x?.prev_questions ?? 0), a = Number(x?.answered ?? 0);
      return { s, q, prev, ans: q ? Math.round((a / q) * 100) : null, visitors: Number(x?.visitors ?? 0) };
    });
    return list.sort((a, b) => b.q - a.q || a.s.name.localeCompare(b.s.name));
  }, [usage, sites]);
  const total = rows.reduce((t, r) => t + r.q, 0);
  const max = Math.max(1, ...rows.map((r) => r.q));

  return (
    <div>
      <div className="centerh">
        <h2 style={{ fontSize: "clamp(30px,3.6vw,40px)" }}>Which websites use your chatbot most</h2>
        <p>Questions visitors asked on each client's site. Busy sites are where answers matter most.</p>
        <div style={{ marginTop: 22 }}>
          <Seg label="Period" value={days} onChange={setDays} options={[["7", "Last 7 days"], ["30", "Last 30 days"]]} />
        </div>
      </div>
      <div className="panel" style={{ marginTop: 28 }}>
        {err && <div className="errbox" style={{ marginBottom: 14 }}>{err}</div>}
        {!sites.length ? (
          <Empty title="No websites yet">Add a client's website and its usage shows up here.</Empty>
        ) : (
          <>
            <div className="ph">
              <h3>{n(total)} questions across {sites.length} website{sites.length > 1 ? "s" : ""}</h3>
              <span>Share of all questions · change vs the {days} days before</span>
            </div>
            <ol className="rank">
              {rows.map((r, i) => {
                const share = total ? Math.round((r.q / total) * 100) : 0;
                const delta = r.prev ? Math.round(((r.q - r.prev) / r.prev) * 100) : null;
                return (
                  <li key={r.s.id}>
                    <span className="rk">{i + 1}</span>
                    <Logo s={r.s} size={36} />
                    <div className="nm">
                      <a href={`#/websites/${r.s.id}`}><b>{r.s.name}</b></a>
                      <a className="host" href={r.s.site_url} target="_blank" rel="noopener noreferrer">{hostOf(r.s.site_url)} {Icons.link}</a>
                    </div>
                    <div className="barcell" title={`${share}% of all questions`}>
                      <span className="track"><i style={{ width: `${Math.max(r.q ? 2 : 0, (r.q / max) * 100)}%`, background: r.s.color }} /></span>
                    </div>
                    <span className="num"><b>{n(r.q)}</b><small>{share}%</small></span>
                    <span className={"delta " + (delta == null ? "" : delta >= 0 ? "up" : "down")}>
                      {delta == null ? (r.q ? "new" : "–") : <>{delta >= 0 ? Icons.up : Icons.down}{Math.abs(delta)}%</>}
                    </span>
                    <span className="num x1"><b>{r.ans == null ? "–" : r.ans + "%"}</b><small>answered</small></span>
                    <span className="num x2"><b>{n(r.visitors)}</b><small>visitors</small></span>
                  </li>
                );
              })}
            </ol>
            <DailyChart daily={daily} colors={Object.fromEntries(sites.map((s) => [s.id, s.color]))} names={Object.fromEntries(sites.map((s) => [s.id, s.name]))} />
          </>
        )}
      </div>
    </div>
  );
}

function DailyChart({ daily, colors, names }: { daily: { day: string; bot_id: string; questions: number }[]; colors: Record<string, string>; names: Record<string, string> }) {
  const days: string[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    days.push(d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }));
  }
  const byDay = days.map((d) => daily.filter((x) => x.day === d));
  const max = Math.max(1, ...byDay.map((r) => r.reduce((t, x) => t + x.questions, 0)));
  const [hover, setHover] = useState<number | null>(null);
  const H = 120;
  const at = hover ?? 13; // today until a day is hovered or tapped
  const used = Object.keys(names).filter((id) => daily.some((x) => x.bot_id === id && x.questions > 0));
  return (
    <div className="daily">
      <div className="ph" style={{ marginBottom: 10 }}><b style={{ fontWeight: 600 }}>Questions per day, last 14 days</b><span>{at === 13 ? "Today, " : ""}{tip(byDay[at], days[at], names)}</span></div>
      <div className="cols14" style={{ height: H }} onMouseLeave={() => setHover(null)}>
        {byDay.map((r, i) => {
          const sum = r.reduce((t, x) => t + x.questions, 0);
          return (
            <div key={days[i]} className={"col" + (at === i ? " on" : "")} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} title={tip(r, days[i], names)}>
              <div className="stack" style={{ height: (sum / max) * H }}>
                {r.map((x) => <i key={x.bot_id} style={{ flex: x.questions, background: colors[x.bot_id] ?? "#999" }} />)}
              </div>
            </div>
          );
        })}
      </div>
      <div className="axis"><span>{fmt(days[0])}</span><span>Today</span></div>
      <div className="keys">{used.map((id) => <span key={id}><i style={{ background: colors[id] }} />{names[id]}</span>)}</div>
    </div>
  );
}
const fmt = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });
function tip(r: { bot_id: string; questions: number }[], d: string, names: Record<string, string>) {
  const sum = r.reduce((t, x) => t + x.questions, 0);
  if (!sum) return `${fmt(d)}: no questions`;
  return `${fmt(d)}: ${sum} · ` + [...r].sort((a, b) => b.questions - a.questions).slice(0, 3).map((x) => `${names[x.bot_id] ?? "Removed"} ${x.questions}`).join(", ");
}

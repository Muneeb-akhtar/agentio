import { useEffect, useState } from "react";
import { useWs } from "../lib/store";
import { api, friendly, n } from "../lib/data";
import { supabase, SUPABASE_URL } from "../lib/supabase";
import { Icons, Tag } from "../components/ui";

export default function Settings() {
  const { sites, logs, toast } = useWs();
  const [health, setHealth] = useState<{ gemini: boolean; groq: boolean } | null>(null);
  const [herr, setHerr] = useState<string | null>(null);
  const [email, setEmail] = useState("");

  const check = async () => {
    setHerr(null);
    try {
      setHealth(await api.health());
    } catch (e) {
      setHerr(friendly(e));
    }
  };
  useEffect(() => {
    check();
    if (import.meta.env.DEV) setEmail("this computer (no login)");
    else supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);

  const today = new Date().toDateString();
  const todayCount = logs.filter((l) => new Date(l.created_at).toDateString() === today).length;
  const pages = sites.reduce((t, s) => t + s.pages.done, 0);
  const ref = SUPABASE_URL.replace(/^https:\/\//, "").split(".")[0];

  return (
    <section className="fog">
      <div className="wrap">
        <div className="hero" style={{ paddingBottom: 36 }}><h1>Settings</h1><p className="sub">The free services behind every bot. Nothing here costs money.</p></div>
        <div className="sband bleed" style={{ padding: "72px 0", marginTop: 0 }}>
          <div>
            <h2 style={{ fontSize: 36 }}>Your AI keys,<br />in one place</h2>
            <p>Kept as Supabase secrets, never in the browser or in this app. Gemini writes the answers, and Groq takes over when Gemini is busy.</p>
            <div style={{ marginTop: 22 }}><button className="btn line" onClick={async () => { await check(); toast("Checked"); }}>Check again</button></div>
            {herr && <div className="errbox" style={{ marginTop: 14 }}>{herr}</div>}
          </div>
          <div className="pills">
            <div className="pill"><span className="ic" style={{ background: "#3ECF8E" }}>S</span><div className="tx"><b>Supabase</b><small>{ref} · data, crawler, chat</small></div><Tag kind="live">Connected</Tag></div>
            <div className="pill"><span className="ic" style={{ background: "var(--ai)" }}>{Icons.spark}</span><div className="tx"><b>Gemini · writes answers</b><small>secret GEMINI_API_KEY</small></div>{health == null ? <Tag kind="olive">Checking</Tag> : health.gemini ? <Tag kind="live">Set</Tag> : <Tag kind="err">Missing</Tag>}</div>
            <div className="pill"><span className="ic" style={{ background: "var(--coral)" }}>G</span><div className="tx"><b>Groq · backup</b><small>secret GROQ_API_KEY</small></div>{health == null ? <Tag kind="olive">Checking</Tag> : health.groq ? <Tag kind="live">Set</Tag> : <Tag kind="warn">Optional</Tag>}</div>
          </div>
        </div>
        {health && !health.gemini && !health.groq && (
          <div className="callout" style={{ marginTop: 28 }}>
            <b>No AI key yet, so bots can't answer.</b> Get a free key at aistudio.google.com/apikey, then run in the project folder:
            <pre style={{ marginTop: 10 }}>{`npx supabase secrets set GEMINI_API_KEY=your-key --project-ref ${ref}`}</pre>
          </div>
        )}
        <div className="sgrid" style={{ marginTop: 56 }}>
          <div className="box">
            <h3>Free tier use</h3><p>Rough guide to stay inside the free limits.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <Meter label="Questions today (all websites)" v={todayCount} of={1000} unit="of about 1,000 free Gemini requests" />
              <Meter label="Pages read" v={pages} of={sites.length * 200 || 200} unit={`of ${n(sites.length * 200 || 200)} (200 per website)`} />
              <Meter label="Websites" v={sites.length} of={50} unit="no hard limit" />
            </div>
          </div>
          <div className="box">
            <h3>Account</h3><p>Each account only ever sees its own websites.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 14.5 }}>
              <span>Signed in as <b style={{ fontWeight: 600 }}>{email || "…"}</b></span>
              <span style={{ color: "var(--mut)" }}>To let this app preview bots once it's online, add its domain to the APP_HOSTS secret (for example <code>localhost,agentio.vercel.app</code>).</span>
              {!import.meta.env.DEV && <div><button className="btn line" onClick={() => supabase.auth.signOut()}>Sign out</button></div>}
            </div>
          </div>
        </div>
      </div>
      <div style={{ height: 110 }} />
    </section>
  );
}

function Meter({ label, v, of, unit }: { label: string; v: number; of: number; unit: string }) {
  const p = Math.min(100, (v / of) * 100);
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14.5 }}><span>{label}</span><span><b style={{ fontWeight: 600 }}>{n(v)}</b> <span style={{ color: "var(--mut)" }}>{unit}</span></span></div>
      <div className="meter"><i style={{ width: Math.max(1.5, p) + "%", background: p > 80 ? "var(--red)" : undefined }} /></div>
    </div>
  );
}

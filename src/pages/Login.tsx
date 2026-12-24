import { useState } from "react";
import { BotMark } from "../components/BotMark";
import { supabase } from "../lib/supabase";
import { friendly } from "../lib/data";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, text: "Check your email to confirm, then sign in." });
      }
    } catch (err) {
      const t = friendly(err);
      setMsg({ ok: false, text: /Invalid login/i.test(t) ? "Wrong email or password." : t });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="vis" aria-hidden="true" style={{ position: "fixed", inset: "auto 0 0 0", height: 360, margin: 0 }}>
        <div className="glow"></div>
        <div className="arch">
          {[0, 1, 2, 3, 4, 5].map((k) => (
            <i key={k} style={{ left: k * 17, right: k * 17, height: 330 - k * 17, opacity: 1 - k * 0.05 }} />
          ))}
        </div>
      </div>
      <form className="loginCard" onSubmit={submit}>
        <a className="mark" href="#/" style={{ justifyContent: "center" }}><BotMark />Agentio</a>
        <h1 style={{ fontSize: 34, textAlign: "center", marginTop: 18 }}>{mode === "in" ? "Welcome back" : "Create your workspace"}</h1>
        <p className="sub" style={{ fontSize: 15, textAlign: "center", marginTop: 8 }}>The chatbots you run for client websites, in one place.</p>
        <label className="f">Email<input className="in" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="f">Password<input className="in" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {msg && <div className={msg.ok ? "callout" : "errbox"}>{msg.text}</div>}
        <button className="btn red lg" disabled={busy}>{busy ? "One moment…" : mode === "in" ? "Sign in" : "Create account"}</button>
        <button type="button" className="linkbtn" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "First time here? Create an account" : "Already have an account? Sign in"}
        </button>
      </form>
    </div>
  );
}

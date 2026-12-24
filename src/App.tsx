import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LOCAL_OWNER, supabase } from "./lib/supabase";
import { WorkspaceProvider, useWs } from "./lib/store";
import { Icons } from "./components/ui";
import { BotMark } from "./components/BotMark";
import { useScrollMotion } from "./lib/motion";
import Login from "./pages/Login";
import Home from "./pages/Home";
import Websites from "./pages/Websites";
import Website from "./pages/Website";
import Conversations from "./pages/Conversations";
import Settings from "./pages/Settings";

export function useRoute() {
  const read = () => (location.hash.replace(/^#\/?/, "") || "").split("?")[0].split("/").filter(Boolean);
  const [parts, setParts] = useState(read);
  useEffect(() => {
    const on = () => {
      setParts(read());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return parts;
}
export const go = (path: string) => (location.hash = "#/" + path.replace(/^\//, ""));

class Boundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { err: String((e as Error)?.message ?? e) };
  }
  componentDidCatch(e: unknown) {
    console.error(e);
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="wrap hero">
        <h2>Something on this screen broke.</h2>
        <p className="sub">{this.state.err}</p>
        <div style={{ marginTop: 24 }}>
          <button className="btn" onClick={() => { this.setState({ err: null }); go(""); }}>Back to Home</button>
        </div>
      </div>
    );
  }
}

function Toast({ msg }: { msg: { text: string; undo?: () => void; id: number } | null }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(false), [msg]);
  return (
    <div className={"toast" + (msg && !hidden ? " on" : "")} role="status">
      <span>{msg?.text}</span>
      {msg?.undo && <button onClick={() => { msg.undo!(); setHidden(true); }}>Undo</button>}
    </div>
  );
}

function Shell() {
  const parts = useRoute();
  const { sites, error, reload } = useWs();
  const [noticeOff, setNoticeOff] = useState(false);
  const failed = sites.find((s) => s.health === "failed" || s.pages.failed > 0 && s.pages.failed >= s.pages.done);
  const tab = parts[0] ?? "";
  const waiting = sites.reduce((t, s) => t + s.waiting, 0);
  useScrollMotion(parts.join("/"));
  const navs: [string, string][] = [["", "Home"], ["websites", "Websites"], ["conversations", "Conversations"], ["settings", "Settings"]];

  let page: ReactNode;
  if (tab === "websites" && parts[1]) page = <Website id={parts[1]} />;
  else if (tab === "websites") page = <Websites />;
  else if (tab === "conversations") page = <Conversations />;
  else if (tab === "settings") page = <Settings />;
  else page = <Home />;

  return (
    <>
      {failed && !noticeOff && (
        <div className="notice">
          {failed.name}: {failed.health === "failed" ? "the last read of the site failed" : `${failed.pages.failed} pages couldn't be read`}, so its bot may miss answers.{" "}
          <a href={`#/websites/${failed.id}`}>Fix it ↗</a>
          <button aria-label="Dismiss" onClick={() => setNoticeOff(true)}>×</button>
        </div>
      )}
      {error && (
        <div className="notice" style={{ background: "#FCE3E1" }}>
          {error} <a href="#" onClick={(e) => { e.preventDefault(); reload(); }}>Try again</a>
        </div>
      )}
      <header>
        <div className="wrap bar">
          <a className="mark" href="#/"><BotMark />Agentio</a>
          <nav aria-label="Main">
            {navs.map(([p, label]) => (
              <a key={label} href={"#/" + p} aria-current={tab === p ? "page" : undefined}>{label}</a>
            ))}
          </nav>
          <span className="sp"></span>
          <a className="btn line inboxbtn" href="#/conversations?missed" onClick={() => window.dispatchEvent(new Event("agentio:inbox"))}>{Icons.chat} Inbox</a>
          <a className="btn red" href="#/websites?add" onClick={() => window.dispatchEvent(new Event("agentio:add"))}>Add website</a>
        </div>
      </header>
      <main>
        <Boundary key={parts.join("/")}>{page}</Boundary>
      </main>
      <nav className="tabbar" aria-label="Main, phone">
        {navs.map(([p, label], i) => (
          <a key={label} href={"#/" + p} aria-current={tab === p ? "page" : undefined}>
            <span className="ti">{[Icons.home, Icons.globe, Icons.chats, Icons.gear][i]}{p === "conversations" && waiting > 0 && <em>{waiting > 99 ? "99+" : waiting}</em>}</span>
            {p === "conversations" ? "Chats" : label}
          </a>
        ))}
      </nav>
      <footer>
        <div className="wrap">
          <div className="cols">
            <div>
              <a className="mark" href="#/" style={{ marginBottom: 14 }}><BotMark />Agentio</a>
              <p style={{ margin: 0, color: "var(--mut)", maxWidth: "30ch" }}>Your workspace for the chatbots you build and run for client websites.</p>
            </div>
            <div><h4>Websites</h4>{sites.slice(0, 6).map((s) => <a key={s.id} href={`#/websites/${s.id}`}>{s.name}</a>)}{!sites.length && <a href="#/websites?add">Add the first one</a>}</div>
            <div><h4>Workspace</h4><a href="#/">Home</a><a href="#/websites">Websites</a><a href="#/conversations">Conversations</a><a href="#/settings">Settings</a></div>
            <div><h4>Free services</h4><a href="#/settings">Gemini (answers)</a><a href="#/settings">Groq (backup)</a><a href="#/settings">Supabase (data and crawler)</a></div>
          </div>
          <div className="legal">
            <span>Agentio · private workspace</span>
            {!LOCAL_OWNER && <a href="#" style={{ margin: 0 }} onClick={async (e) => { e.preventDefault(); await supabase.auth.signOut(); }}>Sign out</a>}
          </div>
        </div>
      </footer>
    </>
  );
}

export default function App() {
  // Who is using the dashboard: "local" in local owner mode, the user id when signed in, null when not.
  const [owner, setOwner] = useState<string | null | undefined>(undefined);
  const [msg, setMsg] = useState<{ text: string; undo?: () => void; id: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const toast = useCallback((text: string, undo?: () => void) => {
    setMsg({ text, undo, id: Date.now() });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), undo ? 6000 : 3000);
  }, []);

  useEffect(() => {
    if (LOCAL_OWNER) {
      fetch("/__agentio/owner").then((r) => r.json()).then((j) => setOwner(j.ready ? "local" : null)).catch(() => setOwner(null));
      return;
    }
    supabase.auth.getSession().then(({ data }) => setOwner(data.session?.user.id ?? null));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setOwner(s?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  // Animated launch screen: stays at least ~1.4s, then fades out over the app.
  const [minDone, setMinDone] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setMinDone(true), 1400); return () => clearTimeout(t); }, []);
  const ready = owner !== undefined && minDone;
  useEffect(() => { if (ready) { const t = window.setTimeout(() => setGone(true), 450); return () => clearTimeout(t); } }, [ready]);

  return (
    <>
      {!gone && <Launch leaving={ready} />}
      {owner !== undefined && (<>
      {owner ? (
        <WorkspaceProvider key={owner} toast={toast}>
          <Shell />
        </WorkspaceProvider>
      ) : LOCAL_OWNER ? (
        <NoOwnerKey />
      ) : (
        <Login />
      )}
      </>)}
      <Toast msg={msg} />
    </>
  );
}

/** Launch screen in the chatbot.com style: yellow arches, a chat card typing, the Agentio mark. */
function Launch({ leaving }: { leaving: boolean }) {
  return (
    <div className={"launch" + (leaving ? " out" : "")} role="status" aria-live="polite">
      <div className="launch-art" aria-hidden="true">
        <span className="larch a1"></span><span className="larch a2"></span><span className="larch a3"></span>
        <div className="launch-card">
          <div className="lc-row me"><BotMark size={22} /><b className="lc-bub">Hi! How can I help?</b></div>
          <div className="lc-row you"><b className="lc-bub dark">Show me my websites</b></div>
          <div className="lc-row me"><BotMark size={22} /><b className="lc-bub typing"><em></em><em></em><em></em></b></div>
        </div>
      </div>
      <div className="mark launch-mark"><BotMark size={40} />Agentio</div>
      <p className="launch-sub">Opening your workspace</p>
      <div className="launch-bar"><span></span></div>
    </div>
  );
}

/** Local owner mode only, if the dev server has no owner key (should not happen once set up). */
function NoOwnerKey() {
  return (
    <div className="wrap hero" style={{ maxWidth: 680 }}>
      <a className="mark" href="#/" style={{ justifyContent: "center" }}><BotMark />Agentio</a>
      <h1 style={{ marginTop: 24, fontSize: 36 }}>Your workspace key is missing</h1>
      <p className="sub">The file <code>.env.local</code> in the Agentio folder should hold <code>AGENTIO_OWNER_KEY</code>. Restore it, then restart <code>npm run dev</code>.</p>
      <div style={{ marginTop: 24 }}><button className="btn" onClick={() => location.reload()}>Reload</button></div>
    </div>
  );
}

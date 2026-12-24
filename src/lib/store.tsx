import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, friendly, groupMisses, type Bot, type Job, type Log, type PageStat, type Usage } from "./data";

export type Site = Bot & {
  usage: Usage; pages: PageStat; job: Job | null; recent: Log[]; waiting: number;
  health: "live" | "reading" | "failed" | "new";
};

type Ctx = {
  sites: Site[]; logs: Log[]; misses: ReturnType<typeof groupMisses>; daily: { day: string; bot_id: string; questions: number }[];
  loading: boolean; error: string | null; reload: () => Promise<void>; site: (id: string) => Site | undefined;
  toast: (text: string, undo?: () => void) => void;
};
const C = createContext<Ctx | null>(null);
export const useWs = () => {
  const c = useContext(C);
  if (!c) throw new Error("useWs outside provider");
  return c;
};

const ZERO = (id: string): Usage => ({ bot_id: id, questions: 0, answered: 0, unanswered_open: 0, visitors: 0, last_question_at: null, prev_questions: 0 });

export function WorkspaceProvider({ children, toast }: { children: ReactNode; toast: Ctx["toast"] }) {
  const [state, set] = useState<{ sites: Site[]; logs: Log[]; misses: Ctx["misses"]; daily: Ctx["daily"] }>({ sites: [], logs: [], misses: [], daily: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const reload = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      // Each part fails on its own: a broken stat must not blank the whole dashboard.
      const [bots, usage, pages, jobs, logs, daily, missed] = await Promise.all([
        api.bots(),
        api.usage(7).catch(() => [] as Usage[]),
        api.pageStats().catch(() => [] as PageStat[]),
        api.jobs().catch(() => [] as Job[]),
        api.logs({ limit: 300 }).catch(() => [] as Log[]),
        api.daily(14).catch(() => []),
        api.logs({ filter: "missed", limit: 1000 }).catch(() => null),
      ]);
      // "Waiting" counts different questions, the same way the lists group them; repeats show as "4×".
      const misses = groupMisses(missed ?? logs);
      const sites: Site[] = bots.map((b) => {
        const u = usage.find((x) => x.bot_id === b.id) ?? ZERO(b.id);
        const job = jobs.find((j) => j.bot_id === b.id) ?? null;
        const p = pages.find((x) => x.bot_id === b.id) ?? { bot_id: b.id, done: 0, failed: 0, pending: 0 };
        const running = job && ["queued", "discovering", "crawling"].includes(job.status);
        const health: Site["health"] = running || b.status === "indexing" ? "reading" : b.status === "error" || job?.status === "error" ? "failed" : b.status === "new" ? "new" : "live";
        return {
          ...b,
          usage: { ...u, questions: Number(u.questions), answered: Number(u.answered), unanswered_open: Number(u.unanswered_open), visitors: Number(u.visitors), prev_questions: Number(u.prev_questions) },
          pages: { ...p, done: Number(p.done), failed: Number(p.failed), pending: Number(p.pending) },
          job, recent: logs.filter((l) => l.bot_id === b.id).slice(0, 3), waiting: missed ? misses.filter((m) => m.bot_id === b.id).length : Number(u.unanswered_open), health,
        };
      });
      set({ sites, logs, misses, daily: daily.map((d) => ({ ...d, questions: Number(d.questions) })) });
      setError(null);
    } catch (e) {
      setError(friendly(e));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  // Refresh while any site is being read, and every minute otherwise (only when the tab is visible).
  const reading = state.sites.some((s) => s.health === "reading");
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && reload(), reading ? 5000 : 60000);
    return () => clearInterval(t);
  }, [reading, reload]);

  const value = useMemo<Ctx>(
    () => ({ ...state, loading, error, reload, toast, site: (id) => state.sites.find((s) => s.id === id) }),
    [state, loading, error, reload, toast],
  );
  return <C.Provider value={value}>{children}</C.Provider>;
}

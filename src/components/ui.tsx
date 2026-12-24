import type { ReactNode } from "react";
import type { Site } from "../lib/store";

const svg = (d: ReactNode, size = 18) => (
  <svg className="i" viewBox="0 0 24 24" style={{ width: size, height: size }} aria-hidden="true">{d}</svg>
);
export const Icons = {
  home: svg(<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />, 22),
  globe: svg(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9S9 6 12 3z" /></>, 22),
  chats: svg(<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-5 4v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />, 22),
  gear: svg(<><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></>, 22),
  bot: svg(<><rect x="4" y="7" width="16" height="12" rx="4" /><path d="M12 3v4M9 12h.01M15 12h.01M9.5 15.5h5" /></>),
  chat: svg(<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-5 4v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />),
  check: svg(<><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>),
  wait: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  spark: svg(<path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z" />),
  users: svg(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.8c1.9.6 3.1 2.3 3.5 5.2" /></>),
  link: svg(<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />, 15),
  back: svg(<path d="M15 6l-6 6 6 6" />, 16),
  up: svg(<path d="M12 19V5M6 11l6-6 6 6" />, 14),
  down: svg(<path d="M12 5v14M6 13l6 6 6-6" />, 14),
};

export function Tag({ kind, children }: { kind: "live" | "err" | "warn" | "peach" | "olive"; children: ReactNode }) {
  return <span className={`tag t-${kind}`}>{children}</span>;
}

export function StatusTag({ s }: { s: Site }) {
  if (s.health === "reading") return <Tag kind="warn">Reading {s.job ? `${s.job.pages_done} of ${s.job.pages_found || "?"}` : "…"}</Tag>;
  if (s.health === "failed") return <Tag kind="err">Read failed</Tag>;
  if (s.health === "new") return <Tag kind="olive">Not read yet</Tag>;
  return <Tag kind="live">Live</Tag>;
}

export function Logo({ s, size = 44 }: { s: { name: string; color: string }; size?: number }) {
  return (
    <span className="logo" style={{ background: s.color, width: size, height: size, borderRadius: size * 0.28, fontSize: size * 0.4 }}>
      {s.name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} role="tab" aria-selected={v === value} onClick={(e) => { onChange(v); e.currentTarget.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); }}>{l}</button>
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="done" style={{ padding: "40px 24px" }}>
      <b style={{ display: "block", color: "var(--ink)", fontSize: 17, fontWeight: 600, marginBottom: 6 }}>{title}</b>
      {children}
    </div>
  );
}

export const initials = (s: string) => s.replace(/[^\p{L}\p{N} ]/gu, "").split(" ").filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "V";
export const AV = ["#F7D4C7", "#E9ECDF", "#FFE8A3", "#D8E6FF", "#EAD9FF"];

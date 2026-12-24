import { useId } from "react";

/** Agentio brand mark: a friendly bot in a chat bubble. Eyes blink and the antenna glows (CSS in app.css). */
export function BotMark({ size = 30, className = "" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={"bot " + className} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Agentio">
      <defs>
        <linearGradient id={`hd${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE07A" /><stop offset="1" stopColor="#FEC72E" /></linearGradient>
        <linearGradient id={`bg${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2A2A31" /><stop offset="1" stopColor="#141417" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#bg${id})`} />
      <path d="M32 19V12" stroke="#FEC72E" strokeWidth="3.2" strokeLinecap="round" />
      <circle className="bot-ant" cx="32" cy="10" r="4.6" fill="#EE0007" />
      <circle cx="30.6" cy="8.6" r="1.4" fill="#FF8A8A" />
      <rect x="7.5" y="30" width="5" height="11" rx="2.5" fill="#E27042" />
      <rect x="51.5" y="30" width="5" height="11" rx="2.5" fill="#E27042" />
      <path d="M23 18h18a12 12 0 0 1 12 12v10a12 12 0 0 1-12 12H24l-7.5 5.2c-.9.6-2-.2-1.8-1.2l1.1-6.3A12 12 0 0 1 11 40V30a12 12 0 0 1 12-12z" fill={`url(#hd${id})`} />
      <rect x="17" y="25" width="30" height="20" rx="10" fill="#1B1B20" />
      <g className="bot-eyes">
        <ellipse cx="25.5" cy="35" rx="3.4" ry="4" fill="#F2FDAC" />
        <ellipse cx="38.5" cy="35" rx="3.4" ry="4" fill="#F2FDAC" />
        <circle cx="26.6" cy="33.6" r="1.1" fill="#fff" />
        <circle cx="39.6" cy="33.6" r="1.1" fill="#fff" />
      </g>
      <path d="M28.5 41.2q3.5 2.3 7 0" stroke="#F7A482" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

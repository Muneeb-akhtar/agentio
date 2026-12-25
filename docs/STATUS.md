# Status (updated 2026-12-24)

## Done
- Phase 1 core RAG: schema, RLS, hybrid search, crawler + embeddings, cron safety net (tested on htmx.org).
- **Dashboard rebuilt in React + Vite** in the approved design (Home, Websites, website page, Conversations, Settings, Login). The old Next.js app is in `_old_nextjs/` (safe to delete).
- **Chat moved into the `widget` Edge Function** (no server needed): domain check, per-visitor and per-day limits, search over the bot's pages + owner answers, streaming answer (Gemini, Groq backup), logging with answered/unanswered, visitor ratings. Deployed.
- **Usage per website**: `usage_by_bot(days)` and `usage_daily(days)` (Home ranking + 14-day chart).
- **Multi-tenancy hardened**: owners can only write safe bot columns (not status, key or owner); input checks on name, URL, colour, domains, limits; new `answers` table with RLS; owners can only mark their own chats handled.
- **Tested**: a second test account (test-tenant-b@agentio.invalid) can't read, change or delete the first account's bots, chats or answers, and vice versa; anon sees nothing; wrong domain and unknown keys are refused by the widget function. UI clicked through with mocked data: no console errors.

- **No login, no account (Muneeb's choice)**: `npm run dev` opens straight to the dashboard. `.env.local` holds `AGENTIO_OWNER_KEY` (made on his PC, never leaves it). The dev server proxies `/sb/*` to Supabase and adds the key; the DB maps the key's sha256 to the owner (`request_owner()`), and RLS uses that. Production builds keep normal sign-in.
- **Dev server address**: on Muneeb's PC Vite bound only to IPv6 `::1`, so `127.0.0.1:5173` refused. `vite.config.ts` now binds `127.0.0.1` (strictPort) and uses `import.meta.dirname`. Open http://127.0.0.1:5173.
- **Animated launch screen** (`Launch` in `src/App.tsx`, styles at the end of `src/app.css`): yellow arches + chat card, shown at least 1.4s, then fades into the app.

- **Brand + motion**: Agentio bot logo (`src/components/BotMark.tsx`, `public/favicon.svg`; eyes blink, antenna glows) in header, footer, loader, favicon; white bot on the chat launcher (`public/widget.js`). Page fade-in, staggered card/tile entrances, hover lifts, sliding nav underline (end of `src/app.css`, respects reduced motion).

- **Scroll + hover motion**: `src/lib/motion.ts` reveals sections, cards, rows and tiles as they scroll in (staggered fade/rise), counts stat numbers up once, grows usage bars and the daily chart. Hover: card lift + border, panel shadow, row tint, link underline slide, button press. One easing (`--ease`), 150 to 600ms, off for reduced motion. Effect cleanup unmarks unrevealed elements (StrictMode runs effects twice in dev; without this most of the page stayed invisible).

- **Type scale matched to chatbot.com** (end of `src/app.css`): 90px header, 16.5px/600 nav, bold 17px header buttons, 66px/700 hero heading, 22px subtitle, 58px-tall wide CTA, 16px checks. Compared side by side at his screen scale.

- **Widget host build (Dec 10)**: `npm run build:widget` builds only the chat iframe + `public/` into `dist-widget/` (no dashboard). `VITE_WIDGET_ORIGIN` sets the address the Install snippet uses (`WIDGET_ORIGIN`, `src/lib/config.ts`); live preview stays local. **Live at https://agentio-widget.vercel.app** (Vercel Hobby project `agentio-widget`, widget.js/widget.html return 200, no frame-blocking headers); `.env` has `VITE_WIDGET_ORIGIN` set to it. Backups of changed files in `backups/2026-12-10-pre-widget-host/`.
- **Small-screen and readability fixes (Dec 24)**, same design: phone tab bar (`.tabbar` in `src/App.tsx`), section tabs scroll sideways, usage ranking stacks below 1000px, Inbox and Add website work when already on their page (`agentio:inbox` / `agentio:add` events), darker faint text, daily chart works by tap and has a legend, "waiting" counts different questions (`misses` in `src/lib/store.tsx`). Styles are at the end of `src/app.css`. Backup: `backups/2026-12-24-pre-phone-fixes/`.

- **First real site: zappos.pk (Dec 24)**, bot "ZAP POS", 123 pages. **Live on the site since Dec 24** (script line in ZAP-POS `src/zappos-web/index.html`). Gemini key is set and works.
- **Answer fixes (Dec 24, deployed)**. Crawler: keeps the caption or column name in front of comparison text (a competitor's support hours were given as ours), table rows become "Column: value" lines, phone/email/WhatsApp/social links are read from the home page's header and footer, waits and retries when Supabase limits self-calls. Chat: follow-ups, Urdu and Roman Urdu are rewritten into one English search question (one extra Gemini call, only for those), search takes 10 passages without repeats, answers are logged before the stream closes. Backup: `backups/2026-12-24-pre-bot-fixes/`.
- **Robot eyes (Dec 24)**: the robot on the chat button and in the chat window looks around and blinks (still under reduced motion). Deployed to https://agentio-widget.vercel.app; live files match `dist-widget`. Animation not yet watched in a browser.
- **Sales answers, limits and saved answers (Dec 24, `widget` function v6 deployed)**: per-bot `persona`, `cta_label`, `cta_url`; strict prompt limits; `guard.ts` checks figures against the site text; `answer_cache` reuses answers to repeated first questions; small-to-big search with 8 passages. Test numbers: `docs/SEARCH-TESTS.md`.
- **Chat window opens at once (Dec 24, deployed)**: it used to stay blank until the server sent the bot's settings (about 4 seconds after an idle spell). Now it draws from `data-name` / `data-welcome` on the script tag or the last visit, `widget.js` loads the window after the page is done, and the settings are asked for when the visitor points at or taps the button. Backup: `backups/2026-12-24-pre-instant-open/`.
- **Answer language (Dec 24, `widget` function v9 deployed)**, Muneeb's rule: Roman Urdu questions get Roman Urdu, Urdu script gets Urdu script, never Hindi script; English stays English. `lang.ts` picks the language and checks the script of the answer; a wrong part is rewritten before the visitor sees it. The bot's own fixed lines are in all three. Gemini sometimes ends a Roman Urdu answer mid-sentence without a finish reason: the bot now asks for the rest (`CutOff` in `ai.ts`) and never saves a cut answer.
- **Replies that are easy to scan (Dec 24)**, Muneeb's ask ("don't make paragraphs"): one-line answer, short points with bold labels, one next step. Server side deployed (`widget` function v11): layout rules in `systemPrompt`, `compareLayout` asks for a table when the question is about plans, prices or differences. The chat window sends `tables: true`; older windows get points instead, and saved answers are kept apart (`table:` keys). Chat window (`rich()` and `table()` in `src/widget/main.ts`): tables up to 3 columns, wider ones as blocks, right to left for Urdu, and a long answer no longer scrolls its start out of view. **The chat window part is deployed.** Backup: `backups/2026-12-24-pre-reply-layout/`.
- **Compact chat window that fits (Dec 24)**, Muneeb's asks ("make them fit properly", then "its too big" about a taller version): 340x420 on computers, shorter when the browser window is, always above the round button (only windows under 440px high cover it). Everything inside is a size down, the opening screen never scrolls, and shorter windows show three or two starter questions. Slim scrollbar in the bot's colour. Phones stay full screen. LIVE on agentio-widget.vercel.app since Dec 24, with Muneeb's yes.
- **The chat's blue matches the site (Dec 24)**, Muneeb's ask ("colure dont match"): new `data-color-dark` on the script tag gives the dark theme its own colour; the button, header icon and send button use the exact colour, and the visitor's bubble and small links use a slightly deeper shade so the text stays readable (4.7:1 on zappos.pk's blue). The colour on the script tag beats a remembered one. LIVE on agentio-widget.vercel.app since Dec 24, with Muneeb's yes.
- **The crawler reads plan cards (Dec 25, deployed, `crawl` v6)**: lists built from plain divs inside repeated cards (price plans) become one section per card with its name; cards repeated on every page are stored only for the home page, the `cta_url` page and the first page they are seen on; neighbouring elements get a space ("City Lahore", not "CityLahore"); up to 80 passages per page (was 40, which cut the ends of long comparison pages). A table that is only drawn after a click (zappos.pk's plan comparison) is still not read. zappos.pk re-crawled Dec 25: 123 pages, no errors. Two hand-added `answers` (plan contents; city and social links) became duplicates; Muneeb approved deleting them on Dec 25.

- **On GitHub (Dec 24)**: https://github.com/Muneeb-akhtar/agentio, PUBLIC at Muneeb's request, no keys. `CLAUDE.md`, this file, all database migrations and presentation pictures (`docs/visuals/`) are in it. Not in the repo (see `.gitignore`): `.env*`, `backups/`, `_old_nextjs/`. The Supabase publishable key now comes only from `.env`; builds need it there.

## Waiting on Muneeb
- Optional: free `GROQ_API_KEY` as a Supabase secret. Gemini free refuses at about 15 questions a minute; Groq then takes over.
- Run `npm install` then `npm run dev` in D:\Projects\Agentio to use it locally.
- Restart `npm run dev` so the Install snippet picks up `VITE_WIDGET_ORIGIN`.
- Dashboard hosting is still local only (fine: private tool).

## Next
- Headless rendering for JavaScript-only sites (pages marked "Skipped: little text").
- Extra sources: single URLs, PDFs, pasted text.
- Remove pages that disappeared from a site on re-crawl.
- Email or webhook alert when a new question goes unanswered.

## Test data in the DB
- test-owner@agentio.invalid (bot "Test: htmx") and test-tenant-b@agentio.invalid (bot "Test: tenant B"), plus a few sample chat logs.

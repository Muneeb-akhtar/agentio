# Architecture

![How Agentio works](visuals/how-it-works.png)

Full design doc (with diagram and free-tier trade-offs): https://claude.ai/artifact/HMCUS9yLG6M8PgN6u6veFE

## Decisions
| Decision | Choice | Why |
| --- | --- | --- |
| Answer model | Gemini free tier (`gemini-3.5-flash-lite`), Groq (`openai/gpt-oss-120b`) fallback on 429/errors | Free; swappable in `supabase/functions/widget/ai.ts` |
| Embeddings | Supabase `gte-small` (384-d) inside Edge Functions | Free, no key. English only |
| Crawler | Own code: robots.txt + sitemap (or link following) + cheerio extraction | Free |
| Search | Hybrid: pgvector cosine + Postgres full-text, merged with reciprocal rank fusion (`match_chunks`) | Better recall than vectors alone; measured in `SEARCH-TESTS.md` |
| Widget | Script tag -> iframe (`widget.html`) from the Agentio host; the iframe and the function both check the page's domain against the bot's allowed list | Style isolation + domain lock without a server |
| App | React + Vite static site; all server work in Edge Functions | Free static hosting, no Node server |
| Tenancy | One tenant per website (bot). Owner rows via `bots.owner_id = request_owner()` (signed-in user, or the local owner key) + RLS and column grants; widget paths scoped by the bot resolved from its public key | Strict isolation, single owner account |

## Flows
**Indexing:** dashboard inserts bot (RLS) -> `crawl` fn `start` (verifies user JWT + ownership) -> `discover` (robots, sitemaps, else links mode) upserts `pages` -> `process` loop: claim one page (`claim_next_page`), fetch, extract, chunk, insert chunks (no embedding) -> when no pages left, `embedBatch` claims chunks (`claim_chunks`) and embeds ~0.9s worth per call -> `refresh_job` marks job done and bot `ready`. Each call re-invokes itself via `EdgeRuntime.waitUntil(fetch)` with the internal secret.

**Chat:** widget iframe -> `widget` fn `chat` (bot by public key, domain check vs `page_url` + `APP_HOSTS`, rate limits 10/min/visitor + `bots.daily_message_limit`; a repeated first question is served from `answer_cache`; `lang.ts` picks English, Roman Urdu or Urdu; follow-ups and Urdu are rewritten into one English search question; embed it; `match_chunks` twice (all words, any word), then up to 8 passages with their neighbours from the same page, plus `match_answers` top 2 and, for bots with a persona, the page at `cta_url`; insert `chat_logs`) -> system prompt with `<source>` blocks -> stream from provider, sentence by sentence through `guard.ts` (no figures that are not in the material) and the script check in `lang.ts` -> model says `NOT_FOUND` when unsupported -> bot miss message (`miss_mode`) -> stream ends with `\u0000META:` + JSON (log id, answered, sources, contact, cta) -> log updated with answer, `answered`, provider.

**Dashboard:** browser Supabase client with the owner's JWT; RLS scopes everything. Crawl start via `crawl` fn (verifies JWT + ownership). Usage via `usage_by_bot`, `usage_daily`, `page_stats` (security invoker).

## Schema (public)
- `bots`: id, owner_id, name, site_url, public_key (`pk_` + 24 hex), allowed_domains[], welcome_message, color, status (new|indexing|ready|error), page_limit (200), daily_message_limit (300)
- `crawl_jobs`: id, bot_id, status (queued|discovering|crawling|done|error), mode (sitemap|links), pages_found, pages_done, error, last_activity_at, finished_at
- `pages`: id, bot_id, job_id, url (unique per bot), title, status (pending|processing|done|skipped|error), content_hash, attempts, claimed_at, error
- `chunks`: id, bot_id, page_id, url, title, heading, content, embedding vector(384) nullable, tsv (generated), embed_claimed_at. HNSW + GIN indexes. No client access (RLS, no policies)
- `chat_logs`: id, bot_id, visitor_id, page_url, question, answer, sources jsonb, provider, answered (null = no AI reply), resolved (owner handled), rating (-1/1)
- `answers`: id, bot_id, question, answer (owner-written, searched before pages). Owner CRUD via RLS
- `bots` also: miss_mode (say|lead|whatsapp), contact. Owners can write only name, site_url, allowed_domains, welcome_message, color, page_limit, daily_message_limit, miss_mode, contact (column grants); check constraints on each
- `bots` also: persona, cta_label, cta_url (behaviour and button of a selling bot), knowledge_version (raised by triggers when anything that can change an answer changes)
- `answer_cache`: bot_id + key, version, answer, sources, created_at. Service role only; used for 7 days and only while the version matches
- RLS: owners read/write own bots; read own jobs/pages/chat_logs. Everything else via service role in Edge Functions.
- Owner RPCs (security invoker): `usage_by_bot`, `usage_daily`, `page_stats`.
- Functions (service_role only): `match_answers`, `claim_next_page`, `claim_chunks`, `refresh_job`, `match_chunks`, `internal_secret`, `kick_crawler` (pg_net). `private.settings` holds the internal secret.
- Cron: `agentio-resume-crawls` every minute kicks jobs in `crawling` idle > 90s.

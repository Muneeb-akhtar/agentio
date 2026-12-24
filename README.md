![Agentio: chatbots that know the website they're on](docs/visuals/banner.png)

# Agentio

Agentio builds and runs AI chatbots for websites. Paste a site's address, let Agentio read its pages, add one script tag, and visitors get answers based on what the site says.

- **Answers from the site.** When the site doesn't cover a question, the bot says so and the question waits for the owner.
- **Checks figures.** A sentence with a price, percentage or longer number that isn't in the site's text is not shown.
- **English, Urdu and Roman Urdu.** The bot replies in the visitor's language.
- **Many websites, kept apart.** Each site has its own pages, answers, chats, limits and key.
- **Built on free plans.** Supabase, Gemini (with Groq as an optional backup) and Vercel.

## How it works

![How Agentio works: reading a website once, then answering each question](docs/visuals/how-it-works.png)

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Search quality measurements: [docs/SEARCH-TESTS.md](docs/SEARCH-TESTS.md).

## What it looks like

| The chat on a website | The owner's dashboard |
| --- | --- |
| <img src="docs/visuals/chat-example.png" alt="Chat window answering a delivery question with a table" width="340"> | <img src="docs/screens/home-type.png" alt="Dashboard home with a waiting question" width="520"> |

The chat is the real chat window showing a made-up bakery. The dashboard shows a test website.

## Built with

| Part | Technology |
| --- | --- |
| Dashboard | React 19, Vite, TypeScript |
| Chat window | Plain TypeScript in an iframe, loaded by one script tag |
| Backend | Supabase Edge Functions (Deno) |
| Data and search | Postgres with pgvector and full-text search |
| Embeddings | gte-small, built into Supabase |
| Answers | Gemini free tier, Groq as optional backup |

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_PUBLISHABLE_KEY` (Supabase dashboard, Settings, API keys).
3. For the dashboard without a login, add `AGENTIO_OWNER_KEY` to `.env.local` (see "No login" in [CLAUDE.md](CLAUDE.md)).
4. `npm run dev` and open http://127.0.0.1:5173
5. Set the AI key once: `npx supabase secrets set GEMINI_API_KEY=your-key --project-ref your-project-ref`

## Put a bot on a website

Open the website in Agentio, go to Install, and paste the snippet before `</body>`. It works only on the website's own domain and the domains you allow.

## Working on this with Claude

Open this repo in Claude Code. It reads [CLAUDE.md](CLAUDE.md) by itself, which points to [docs/STATUS.md](docs/STATUS.md) (what is done and what is next) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

# Agentio

Private workspace for building and running website chatbots for clients. Free stack: Supabase (data, auth, crawler, chat function), Gemini free tier (Groq backup), React + Vite.

## Run locally
1. `npm install`
2. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_PUBLISHABLE_KEY` (Supabase dashboard, Settings, API keys).
3. `npm run dev` and open http://localhost:5173
4. Set the free AI key once: `npx supabase secrets set GEMINI_API_KEY=your-key --project-ref ptzdiwpzeudfxynuyfsb`

## Put a bot on a client site
Open the website in Agentio, go to Install, and paste the snippet before `</body>`. It only works on the website's own domain and the domains you allow.

## Deploy
`npm run build` and upload `dist/` to any free static host. Add that host to the `APP_HOSTS` Supabase secret so live previews work.

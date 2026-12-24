# Search tests (24 Dec 2026)

60 ZAP POS questions, each with the fact that answers it, run over the 123 pages of zappos.pk.
Embeddings in the test were all-MiniLM-L6-v2 (the live model, gte-small, only runs inside Supabase), and keyword ranking was real Postgres. Use the numbers to compare set-ups, not as the live bot's exact score.

- found: share of questions with the right fact among the passages
- precision: share of passages that hold the fact
- recall: relevant passages found, out of the most that could fit in k

| Set-up | k | found | precision | recall |
|---|---|---|---|---|
| Meaning only, short passages | 10 | 93% | 0.34 | 0.51 |
| Keywords only, short passages | 10 | 83% | 0.35 | 0.48 |
| Hybrid, short passages (before) | 10 | 95% | 0.41 | 0.57 |
| Hybrid, passages of about 600 characters | 8 | 93% | 0.44 | 0.59 |
| Hybrid, passages of about 1,000 characters | 8 | 93% | 0.48 | 0.65 |
| **Hybrid small-to-big (live now)** | 8 | 93% | 0.47 | 0.63 |
| Hybrid small-to-big | 4 | 90% | 0.59 | 0.68 |

- Small-to-big: search on short passages, then give the AI each hit with its neighbours on the same page (up to 1,000 characters). No re-crawl needed, and it works for every bot.
- Passages of 1,000 characters score about the same but need every site re-read.
- The missed questions were "how can I pay" and "what happens when my subscription expires" (both on /plans, which the ZAP POS bot always reads), the phone number (not in the local test copy; on the live site), and one more at k = 8. The three named ones were answered correctly by the live bot.
- Changing the fusion weights moved results by a question or two, so they stayed as they were.
- Figures guard (`supabase/functions/widget/guard.ts`): a sentence with a price, percentage or 3+ digit number that is not in the pages or the question is never shown.

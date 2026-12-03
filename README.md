# GWI Listen

AI-moderated interviews grounded in GWI data. Define an audience, build and sign off a discussion guide, run it as a dynamic text conversation with participants recruited on Prolific, and read the results in a GWI-branded dashboard.

## Flow

1. Define the audience. GWI Spark (via MCP) turns your description into an audience and baseline insights.
2. Set the task: what you need to learn.
3. Build the discussion guide with cited GWI context. Every figure is checked against real GWI tool output, and anything unverifiable is dropped.
4. Sign off. Approval is tied to the guide version, and any edit voids it.
5. Deliver on Prolific. The study is created as a draft, and published only after explicit confirmation.
6. Participants chat with an AI interviewer that follows the guide, adapts follow-ups and adds a limited number of dynamic questions.
7. Results: themes, quotes, sentiment, GWI comparison, adaptations and transcripts. Participants appear as P1, P2 and so on.

## Deploy to Vercel

1. Push this folder to a GitHub repo and import it in Vercel. No build step is needed.
2. Add an Upstash Redis store from the Vercel Marketplace. It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Set the environment variables below.
4. Deploy, open the site and sign in with `ADMIN_PASSWORD`.

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude calls |
| `ADMIN_PASSWORD` | Protects all researcher APIs (required on Vercel) |
| `PROLIFIC_API_TOKEN` | Create and publish studies |
| `GWI_MCP_URL`, `GWI_MCP_TOKEN` | GWI Spark MCP server and its token |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Storage |
| `APP_URL` | Public base URL, if auto-detection is wrong |
| `ANTHROPIC_MODEL` | Optional, default `claude-sonnet-5-5` |
| `INTERVIEW_LIVE_GWI` | Set to `1` to let the interviewer query GWI live |
| `PROLIFIC_RATE_PER_HOUR` | Optional reward rate used for the suggested payment |

## Local development

```
cp .env.example .env
npm run dev          # live calls, needs keys
npm run dev:mock     # no keys: mocked Claude and Prolific
npm run simulate     # API pipeline test against the mock server
node scripts/unit-test.mjs
```

## Safeguards

- GWI figures are private context for the interviewer and are never quoted to participants.
- The completion code is issued only after a real interview (at least 4 participant replies). Early exits are flagged.
- Preview sessions need the admin key and are excluded from results.
- Prolific IDs are never shown in results.

## Not yet verified live

Real Claude calls, the GWI MCP connector endpoint and auth, real Prolific calls (filter mapping, draft and publish behavior), and the Vercel deployment. Test with a small Prolific draft first and check the draft in Prolific before publishing.

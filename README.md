# Auto Reach Engine

**Autonomous Content Distribution Platform** built with **React**, **TypeScript**, **Node.js (Express)**, **persistent JSON/file database**, and the **Google Gemini API**.

Enter a TikTok video URL, select a view objective, and click **START** — the engine analyzes content, discovers relevant authorized channels, generates tailored non-spam captions, queues scheduled jobs with deduplication, tracks verified referral traffic, and rebalances distribution weights automatically.

## Compliance & Transparency Principles

- **Zero fake view bots, fake accounts, or automated video playback.**
- **Zero fake engagement or simulated live analytics.** New campaigns start at `0` referral clicks until real visitors hit `/r/:slug`.
- **No claims of controlling TikTok's recommendation algorithm.**
- **Explicit target disclaimer:** View targets (`1,000` / `5,000` / `10,000` / `50,000` / custom) are campaign objectives, not guaranteed results.
- **Transparent integration statuses:** Every official API integration (`Gemini`, `TikTok Display API`, `Reddit`, `X`, `Discord`, `WordPress`, `LinkedIn`, `Slack`) displays its live environment connection status (`Connected`, `API Key Required`, or `Public oEmbed`).

## Quick Start

```bash
# 1. Install root (backend) and client (frontend) dependencies
npm run install:all

# 2. Configure official API keys (optional — missing keys are surfaced transparently)
cp .env.example .env

# 3. Build backend & frontend
npm run build

# 4. Run automated backend tests
npm test

# 5. Start production server (serves API + React UI on http://localhost:4000)
npm start
```

For local development with hot reload:
```bash
npm run dev:server   # Terminal 1 (Node.js API on :4000)
npm run dev:client   # Terminal 2 (Vite React dev server on :5173)
```

## Architecture

- `server/src/services/tiktok.ts` — URL validation, official public oEmbed metadata fetcher, and TikTok Display API v2 view reader.
- `server/src/services/gemini.ts` — Google Gemini REST content analyzer, audience/publisher matcher, and per-channel caption writer (with transparent local keyword fallback when `GEMINI_API_KEY` is absent).
- `server/src/services/queue.ts` — Persistent distribution job queue with SHA-256 deduplication and daily per-channel anti-spam rate limiting.
- `server/src/services/trafficGuard.ts` — Real-time bot user-agent screening and rapid duplicate click filtering on `/r/:slug`.
- `server/src/services/optimizer.ts` — Smart Distribution Engine that reallocates effort weights to high-performing channels and pauses underperforming channels.
- `server/src/services/scheduler.ts` — Automated interval loop for dispatching due jobs, syncing official views, and running optimizer passes.
- `client/` — Responsive React + TypeScript dark charcoal dashboard with electric blue and silver accents.

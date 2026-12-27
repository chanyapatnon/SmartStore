# SMART STORE AI

AI-powered customer service, sales pipeline, deterministic order validation, human approval gate, and delivery handover platform.

## Project Structure

- `server.ts` — Thin production entrypoint (`node server.ts`)
- `server/` — Modular Express backend (`config`, `middleware`, `services`, `index`)
- `shared/pricing.ts` — Single source of truth for deterministic pricing rules and PDPA PII masking
- `src/` — React 19 + TypeScript + Tailwind CSS v4 frontend (wrapped with `ErrorBoundary`)
- `tests/` — Automated unit & API integration tests (`node --test`)
- `docs/` — Internal assessment report PDF (not served publicly)
- `Dockerfile` & `.github/workflows/ci.yml` — Container deployment and CI pipeline

## Run Locally

**Prerequisites:** Node.js `>=22.18.0` (tested on Node.js `26.15.1` LTS)

1. Install dependencies:
   ```bash
   npm install
   # บน Windows PowerShell ที่บล็อก .ps1 ให้ใช้ npm.cmd แทน npm
   ```
2. Copy `.env.example` to `.env.local` (or `.env`) and set `GEMINI_API_KEY` (and optional `GEMINI_MODEL`, `ALLOWED_ORIGINS`, `LINE_CHANNEL_SECRET`, `META_APP_SECRET`)
3. Run commands:
   - Development: `npm run dev`
   - Type check (strict): `npm run lint`
   - Unit & API tests: `npm test`
   - Build production bundle: `npm run build`
   - Clean build output: `npm run clean`
   - Production server: `NODE_ENV=production node server.ts`

## Docker

```bash
docker build -t smart-store-ai .
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key smart-store-ai
```

<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/6e5fdc88-4626-4a34-86ce-87766eeb78c1

## Run Locally

**Prerequisites:** Node.js 22+ (tested on Node.js 26.15.1 LTS)

1. Install dependencies:
   `npm install` (บน Windows PowerShell ที่บล็อก `.ps1` ให้ใช้ `npm.cmd install`)
2. Copy `.env.example` to `.env.local` (or `.env`) and set `GEMINI_API_KEY` to your Gemini API key
3. Run the app:
   - Development: `npm run dev` (or `npm.cmd run dev`)
   - Check types & build: `npm run lint && npm run build`
   - Production server: `node server.ts` (with `NODE_ENV=production`)

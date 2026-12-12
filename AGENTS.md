# AGENTS.md — PiStack ATS & Career Site Jobs Extractor

- Runtime: Node 22 (`PATH="/usr/local/bin:$PATH"` if default node differs), TypeScript strict ESM.
- Pure HTTP only: ZERO Playwright/Puppeteer/Chromium dependencies, ZERO CAPTCHA circumvention, ZERO external paid APIs.
- Keep `src/` modular:
  - `src/types.ts` — input, normalized job, summary types
  - `src/discovery.ts` — target parser + HTML ATS auto-discovery
  - `src/providers/` — one file per ATS (`greenhouse.ts`, `lever.ts`, `ashby.ts`, `smartrecruiters.ts`, `workable.ts`, `recruitee.ts`, `bamboohr.ts`, `index.ts`)
  - `src/enrich.ts` — deterministic HTML-to-text, salary/currency parser, remote/workplace classifier, seniority classifier, employment type normalizer
  - `src/filters.ts` — keyword, location, remote, department, seniority, recency filters + deduplication
  - `src/http.ts` — polite `fetch` wrapper with timeout, User-Agent, and exponential backoff on 429/5xx
  - `src/main.ts` — Apify Actor entrypoint with PPE `Actor.charge` / `Actor.pushData(..., 'job-extracted')` & `SUMMARY` output
- Always run `npm test` and `npm run build` cleanly before finishing.
- Do not commit `node_modules/`, `storage/`, or `dist/` (add clean `.gitignore`).

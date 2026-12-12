# PiStack ATS & Career Site Jobs Extractor — Specification

## 1. Product Goal & Wedge
A fast, zero-browser, zero-proxy Apify Pay-Per-Event (PPE) Actor that extracts normalized job listings directly from official public ATS job board APIs across **7 major ATS platforms** (**Greenhouse**, **Lever**, **Ashby**, **SmartRecruiters**, **Workable**, **Recruitee**, **BambooHR**) with automatic ATS detection from plain company domains or career page URLs.

- **Positioning:** Replaces slow/overpriced \$4–\$12/1k job scrapers with a pure-HTTP, CAPTCHA-free, AI-agent/MCP-ready Actor at **\$1.50 / 1,000 jobs** (`$0.0015` per `job-extracted` event).
- **Zero browser / zero proxy burn:** Runs on `apify/actor-node:22` with native `fetch`, <128 MB RAM, polite concurrency, and exponential backoff on HTTP 429/5xx.

## 2. Supported ATS Providers (Official Public Endpoints Only)
1. **Greenhouse:** `GET https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
   - Matches URLs like `boards.greenhouse.io/{token}`, `job-boards.greenhouse.io/{token}`, `job-boards.eu.greenhouse.io/{token}`, or `greenhouse:{token}`.
2. **Lever:** `GET https://api.lever.co/v0/postings/{slug}?mode=json` (fallback to `https://api.eu.lever.co/v0/postings/{slug}?mode=json` on 404).
   - Matches `jobs.lever.co/{slug}`, `jobs.eu.lever.co/{slug}`, or `lever:{slug}`.
3. **Ashby:** `GET https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true`
   - Matches `jobs.ashbyhq.com/{slug}` or `ashby:{slug}`.
4. **SmartRecruiters:** `GET https://api.smartrecruiters.com/v1/companies/{slug}/postings?limit=100&offset={offset}` (paginated up to `maxJobsPerCompany`).
   - Matches `careers.smartrecruiters.com/{slug}` or `smartrecruiters:{slug}`.
5. **Workable:** `POST https://apply.workable.com/api/v3/accounts/{slug}/jobs` with JSON body `{ "query": "", "location": [], "department": [], "worktype": [], "remote": [] }` (supports `token` pagination).
   - Matches `apply.workable.com/{slug}` or `workable:{slug}`.
6. **Recruitee:** `GET https://{slug}.recruitee.com/api/offers/`
   - Matches `{slug}.recruitee.com` or `recruitee:{slug}`.
7. **BambooHR:** `GET https://{slug}.bamboohr.com/careers/list`
   - Matches `{slug}.bamboohr.com/careers` or `bamboohr:{slug}`.

### Auto-Discovery Mode
When a target is a plain domain (`stripe.com`) or generic career page URL (`https://linear.app/careers`), the discovery module:
1. Fetches the URL (and if root domain, checks `/careers` and `/jobs` if root HTML has no ATS embed).
2. Scans links, script srcs, iframe srcs, and canonical/redirect URLs for any of the 7 ATS URL patterns above.
3. Emits a clear per-target error/warning record in the run summary (`KEY_VALUE_STORE` `SUMMARY` record) without crashing the run if no supported ATS is detected.

## 3. Input Schema (`.actor/input_schema.json`)
- `targets` (`string[]`, required, default `["greenhouse:stripe", "ashby:linear", "lever:spotify"]`): ATS slugs (`ats:slug`), direct ATS board URLs, or company career URLs/domains.
- `keywords` (`string[]`, optional): Include jobs matching any keyword in title, department, or description.
- `excludeKeywords` (`string[]`, optional): Exclude jobs matching any keyword in title.
- `locations` (`string[]`, optional): Case-insensitive substring match against job locations.
- `remoteOnly` (`boolean`, default `false`): Return only jobs detected as remote.
- `departments` (`string[]`, optional): Case-insensitive substring filter on department/team.
- `seniorityLevels` (`string[]`, optional): Filter by classified seniority (`intern`, `junior`, `mid`, `senior`, `staff`, `lead`, `manager`, `director`, `vp`, `c_level`).
- `postedWithinDays` (`integer`, optional, min 1): Only return jobs posted/updated within the last N days.
- `includeDescription` (`boolean`, default `true`): Include cleaned plain-text/Markdown job description.
- `maxJobsPerCompany` (`integer`, default `500`, min 1, max 5000).
- `maxTotalJobs` (`integer`, default `2000`, min 1, max 50000).
- `concurrency` (`integer`, default `5`, min 1, max 20).

## 4. Normalized Output Schema (Dataset Items)
Every pushed dataset item conforms strictly to `NormalizedJob`:
- `id`: string (`<ats>:<companySlug>:<externalId>`)
- `ats`: `"greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workable" | "recruitee" | "bamboohr"`
- `companySlug`: string
- `companyName`: string
- `title`: string
- `department`: string | null
- `team`: string | null
- `employmentType`: `"full_time" | "part_time" | "contract" | "intern" | "temporary" | "other"`
- `locationRaw`: string | null
- `locations`: string[]
- `workplaceType`: `"remote" | "hybrid" | "onsite" | "unknown"`
- `isRemote`: boolean
- `seniority`: `"intern" | "junior" | "mid" | "senior" | "staff" | "lead" | "manager" | "director" | "vp" | "c_level" | "unknown"`
- `salaryMin`: number | null
- `salaryMax`: number | null
- `salaryCurrency`: string | null (`USD`, `EUR`, `GBP`, `CAD`, `AUD`, `INR`, etc.)
- `salaryPeriod`: `"year" | "month" | "hour" | "unknown"`
- `salaryRaw`: string | null
- `postedAt`: string | null (ISO-8601)
- `updatedAt`: string | null (ISO-8601)
- `applyUrl`: string
- `jobUrl`: string
- `descriptionText`: string | null (HTML stripped cleanly to readable text/markdown; null when `includeDescription: false`)
- `scrapedAt`: string (ISO-8601)

## 5. Pay-Per-Event (PPE) Billing & Limits
- Use `apify` SDK v3 (`Actor.init()`, `Actor.charge()`, `Actor.pushData()`, `Actor.exit()`).
- Charge `actor-start` (count 1) once on startup.
- Push jobs in batches and charge `job-extracted` for each pushed job via `Actor.pushData(batch, 'job-extracted')` (or explicit `Actor.charge` fallback when running outside PPE billing context).
- Respect `chargeResult.eventChargeLimitReached` immediately: stop fetching further companies/jobs cleanly when the user's max total charge USD limit is reached.
- Save a structured `SUMMARY` JSON object to the default Key-Value Store summarizing targets processed, detected ATS per target, jobs fetched/filtered/pushed, skipped/failed targets, and elapsed ms.

## 6. Quality & Verification Requirements
- TypeScript strict mode (`tsc --noEmit`), ESM, Node 22.
- Deterministic unit tests (Vitest) covering:
  - Target parsing & ATS auto-discovery (URLs, `ats:slug`, HTML links/iframes, redirects)
  - All 7 ATS normalizers (with realistic fixtures for Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, BambooHR)
  - Deterministic salary/currency/period parser, remote/hybrid/onsite classifier, seniority classifier, HTML-to-clean-text converter
  - Filtering (`keywords`, `excludeKeywords`, `locations`, `remoteOnly`, `departments`, `seniorityLevels`, `postedWithinDays`, deduplication, caps)
  - PPE charging & `eventChargeLimitReached` early stop
- Live smoke script (`npm run smoke`) that runs against real public ATS endpoints (e.g. `greenhouse:stripe` or `ashby:linear`) and prints verified job counts + sample normalized JSON.
- Clean `Dockerfile` (`apify/actor-node:22`), `.actor/actor.json`, `.actor/input_schema.json`, `.actor/output_schema.json`, `.actor/dataset_schema.json`, `.actor/pay_per_event.json`, and conversion-focused `README.md`.

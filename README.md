# PiStack ATS & Career Site Jobs Extractor

Get public job listings from seven ATS platforms in one dataset. Paste company career pages or ATS board URLs, filter for the roles you need, and export clean titles, locations, work arrangements, salary ranges, and direct application links. Runs over HTTP without a browser, proxy, or ATS API key.

**$1.50 per 1,000 jobs**, plus **$0.001 per run**. Apify charges $0.0015 for each job saved to the dataset. Excluded and duplicate jobs incur no per-job charge. Set **Maximum cost per run** in Apify Console or pass `maxTotalChargeUsd` as an API run option to cap spending.

## Try it

1. Open the Actor in Apify and choose **Try for free**. The prefilled input includes Stripe, Linear, and Spotify.
2. Add your own career URLs or board slugs and optionally filter by keyword, location, department, seniority, or posting date.
3. Open **Jobs** to browse the overview table and export rows as JSON or CSV. Open **Run summary** to see which ATS was detected and why any target was skipped or failed.

| ATS | Shorthand | Accepted board URL |
| --- | --- | --- |
| Greenhouse | `greenhouse:stripe` | `https://job-boards.greenhouse.io/stripe` |
| Lever | `lever:spotify` | `https://jobs.lever.co/spotify` |
| Ashby | `ashby:linear` | `https://jobs.ashbyhq.com/linear` |
| SmartRecruiters | `smartrecruiters:BoschGroup` | `https://careers.smartrecruiters.com/BoschGroup` |
| Workable | `workable:cloudtalk` | `https://apply.workable.com/cloudtalk` |
| Recruitee | `recruitee:bunq` | `https://bunq.recruitee.com` |
| BambooHR | `bamboohr:flyio` | `https://flyio.bamboohr.com/careers` |

Career-site discovery checks public HTML links and embeds and follows redirects. A root domain also checks `/careers` and `/jobs`. If a site only reveals its ATS after running JavaScript, use the board URL or shorthand directly.

## Example input

```json
{
  "targets": ["greenhouse:stripe", "https://jobs.ashbyhq.com/linear"],
  "keywords": ["engineer", "developer"],
  "excludeKeywords": ["intern"],
  "remoteOnly": true,
  "maxJobsPerCompany": 500,
  "maxTotalJobs": 50,
  "includeDescription": true
}
```

Keywords match the title, department, team, or description. Exclusions match the title. Values within each filter are alternatives, and a job must pass every active filter. `remoteOnly` selects roles classified as remote. `postedWithinDays` checks both posting and update dates. Set `includeDescription` to `false` to omit descriptions from stored rows while retaining description-based matching.

`maxJobsPerCompany` caps postings read per board before filtering. `maxTotalJobs` caps rows saved across all targets. The default concurrency is five targets.

## Example dataset item

```json
{
  "id": "ashby:example:3eabb84a-e90c-42f0-bf25-cd21fb00d61e",
  "ats": "ashby",
  "companySlug": "example",
  "companyName": "Example",
  "title": "Senior Platform Engineer",
  "department": "Engineering",
  "team": "Infrastructure",
  "employmentType": "full_time",
  "locationRaw": "United States",
  "locations": ["United States"],
  "workplaceType": "remote",
  "isRemote": true,
  "seniority": "senior",
  "salaryMin": 150000,
  "salaryMax": 185000,
  "salaryCurrency": "USD",
  "salaryPeriod": "year",
  "salaryRaw": "$150,000–$185,000 per year",
  "postedAt": "2026-07-05T12:00:00.000Z",
  "updatedAt": null,
  "applyUrl": "https://jobs.ashbyhq.com/example/3eabb84a-e90c-42f0-bf25-cd21fb00d61e/application",
  "jobUrl": "https://jobs.ashbyhq.com/example/3eabb84a-e90c-42f0-bf25-cd21fb00d61e",
  "descriptionText": "Build and operate our data platform.",
  "scrapedAt": "2026-07-10T12:00:00.000Z"
}
```

Salary stays in the source currency. Fields missing from the public posting use `null` or `unknown` as appropriate. The default key-value store’s `SUMMARY` record includes per-target counts, discovery warnings, elapsed time, and whether a cap ended the run.

## MCP and AI agents

Connect your agent to Apify MCP. Once the Actor is published, use `fetch-actor-details` with `output.outputSchema` enabled to inspect its fields, then use `call-actor` with `<owner>/pistack-ats-jobs-extractor` and the input JSON above. Pass the spending cap in `callOptions.maxTotalChargeUsd`. After the run finishes, use `get-dataset-items` with the returned dataset ID and `get-key-value-store-record` to read `SUMMARY`. [Apify MCP setup](https://docs.apify.com/mcp)

An agent can take a list of employer career URLs, call the Actor for up to 25 remote engineering roles, and return a shortlist with posting dates, salary, and an application link for each role.

## Run locally

Use Node.js 22.

```sh
npm ci
npm test
npm run build
npm run smoke
npm start
```

`npm start` uses the prefilled targets unless an `INPUT.json` record exists at `storage/key_value_stores/default/INPUT.json`. Results and the summary are written to the local Apify storage folder. The smoke test checks live public boards and accepts optional targets, for example `npm run smoke -- greenhouse:stripe ashby:linear`.

To configure Store billing, select Pay Per Event in Apify Console and register the two events from [`.actor/pay_per_event.json`](.actor/pay_per_event.json), with `job-extracted` as the primary event. [Apify Pay-Per-Event setup](https://docs.apify.com/actors/monetize/pay-per-event)

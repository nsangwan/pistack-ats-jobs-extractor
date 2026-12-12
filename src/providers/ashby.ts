import { htmlToText, parseSalary } from '../enrich.js';
import { normalize, records, structuredSalary } from './common.js';
import type { Provider } from './common.js';
import type { Board } from '../types.js';

interface AshbyJob {
    id?: string;
    title: string;
    department?: string;
    team?: string;
    location?: string;
    secondaryLocations?: { location?: string }[];
    isRemote?: boolean;
    workplaceType?: string;
    employmentType?: string;
    isListed?: boolean;
    descriptionHtml?: string;
    descriptionPlain?: string;
    publishedAt?: string;
    updatedAt?: string;
    jobUrl?: string;
    applyUrl?: string;
    compensation?: {
        scrapeableCompensationSalarySummary?: string;
        compensationTierSummary?: string;
        summaryComponents?: {
            compensationType?: string;
            minValue?: number;
            maxValue?: number;
            currencyCode?: string;
            interval?: string;
        }[];
    };
}

export function normalizeAshby(job: AshbyJob, board: Board, scrapedAt: string, company?: string) {
    if (job.isListed === false) return null;
    const compensation = job.compensation;
    const summary = htmlToText(compensation?.scrapeableCompensationSalarySummary || compensation?.compensationTierSummary);
    const base = compensation?.summaryComponents?.find((item) => /^salary$/i.test(item.compensationType ?? ''));
    const parsed = parseSalary(summary);
    const salary = base && structuredSalary(base.minValue, base.maxValue, base.currencyCode, base.interval, summary);
    const urlId = job.jobUrl?.split(/[?#]/, 1)[0].replace(/\/$/, '').split('/').pop();
    return normalize({
        id: job.id ?? (urlId === board.slug ? undefined : urlId), title: job.title, company, department: job.department, team: job.team,
        locations: [job.location, ...(job.secondaryLocations ?? []).map(({ location }) => location)],
        workplace: job.workplaceType || (job.isRemote ? 'remote' : null), employment: job.employmentType,
        description: job.descriptionHtml || job.descriptionPlain,
        salary: salary ?? (parsed.salaryRaw ? parsed : null), posted: job.publishedAt, updated: job.updatedAt,
        jobUrl: job.jobUrl, applyUrl: job.applyUrl,
    }, board, scrapedAt);
}

export const ashby: Provider = async function* ({ board, http, maxJobs, scrapedAt }) {
    const response = await http.json<{ jobs: AshbyJob[]; organizationName?: string }>(
        `https://api.ashbyhq.com/posting-api/job-board/${board.slug}?includeCompensation=true`,
    );
    for (const job of records(response.jobs, 'jobs').filter((item) => item.isListed !== false).slice(0, maxJobs)) {
        const result = normalizeAshby(job, board, scrapedAt, response.organizationName);
        if (result) yield result;
    }
};

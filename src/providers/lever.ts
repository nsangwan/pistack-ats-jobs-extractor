import { HttpError } from '../http.js';
import { normalize, records, structuredSalary } from './common.js';
import type { Provider } from './common.js';
import type { Board } from '../types.js';

interface LeverJob {
    id: string;
    text: string;
    categories?: { location?: string; allLocations?: string[]; commitment?: string; department?: string; team?: string };
    workplaceType?: string;
    description?: string;
    descriptionPlain?: string;
    lists?: { text?: string; content?: string }[];
    additional?: string;
    additionalPlain?: string;
    salaryDescription?: string;
    salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
    createdAt?: number;
    updatedAt?: number;
    hostedUrl?: string;
    applyUrl?: string;
}

export function normalizeLever(job: LeverJob, board: Board, scrapedAt: string) {
    const range = job.salaryRange;
    const description = [job.description || job.descriptionPlain,
        ...(job.lists ?? []).flatMap((list) => [list.text, list.content]), job.additional || job.additionalPlain, job.salaryDescription,
    ].filter(Boolean).join('\n\n');
    return normalize({
        id: job.id, title: job.text, department: job.categories?.department, team: job.categories?.team,
        locations: [job.categories?.location, ...(job.categories?.allLocations ?? [])],
        workplace: job.workplaceType, employment: job.categories?.commitment, description,
        salary: range && structuredSalary(range.min, range.max, range.currency, range.interval),
        posted: job.createdAt, updated: job.updatedAt, jobUrl: job.hostedUrl, applyUrl: job.applyUrl,
    }, board, scrapedAt);
}

export const lever: Provider = async function* ({ board, http, maxJobs, scrapedAt }) {
    let host = board.region === 'eu' ? 'api.eu.lever.co' : 'api.lever.co';
    const load = () => http.json<LeverJob[]>(`https://${host}/v0/postings/${board.slug}?mode=json`);
    let jobs: LeverJob[];
    try {
        jobs = await load();
    } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 404 || board.region === 'eu') throw error;
        host = 'api.eu.lever.co';
        jobs = await load();
    }
    for (const job of records(jobs, 'postings').slice(0, maxJobs)) {
        const result = normalizeLever(job, board, scrapedAt);
        if (result) yield result;
    }
};

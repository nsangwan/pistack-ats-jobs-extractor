import { normalize, records } from './common.js';
import type { Provider } from './common.js';
import type { Board } from '../types.js';

interface GreenhouseJob {
    id: number;
    title: string;
    company_name?: string;
    location?: { name?: string };
    departments?: { name: string }[];
    metadata?: { name: string; value: unknown }[] | null;
    content?: string;
    first_published?: string;
    updated_at?: string;
    absolute_url?: string;
}

export function normalizeGreenhouse(job: GreenhouseJob, board: Board, scrapedAt: string) {
    const metadata = (pattern: RegExp) => {
        const value = job.metadata?.find((item) => pattern.test(item.name))?.value;
        return typeof value === 'string' ? value : Array.isArray(value) ? value.filter((item) => typeof item === 'string').join(', ') : undefined;
    };
    return normalize({
        id: job.id,
        title: job.title,
        company: job.company_name,
        department: job.departments?.map((item) => item.name).filter(Boolean).join(', '),
        team: metadata(/^team$/i),
        locations: [job.location?.name, ...(job.location?.name?.includes(';') ? job.location.name.split(';') : [])],
        workplace: metadata(/^(?:workplace|workplace type|work location type|work model)$/i),
        employment: metadata(/^employment type$/i),
        description: job.content,
        posted: job.first_published,
        updated: job.updated_at,
        jobUrl: job.absolute_url || (job.id != null
            ? `https://job-boards${board.region === 'eu' ? '.eu' : ''}.greenhouse.io/${board.slug}/jobs/${job.id}` : undefined),
    }, board, scrapedAt);
}

export const greenhouse: Provider = async function* ({ board, http, maxJobs, scrapedAt }) {
    const response = await http.json<{ jobs: GreenhouseJob[] }>(`https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs?content=true`);
    for (const job of records(response.jobs, 'jobs').slice(0, maxJobs)) {
        const result = normalizeGreenhouse(job, board, scrapedAt);
        if (result) yield result;
    }
};

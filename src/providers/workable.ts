import { getDetail, idPath, locationLabel, normalize, records } from './common.js';
import type { Provider } from './common.js';
import type { Board } from '../types.js';

interface WorkableLocation { city?: string; region?: string; country?: string; hidden?: boolean }
interface WorkableJob {
    id?: number;
    shortcode?: string;
    title: string;
    company?: string;
    department?: string[] | string;
    location?: WorkableLocation;
    locations?: WorkableLocation[];
    workplace?: string;
    remote?: boolean;
    type?: string;
    employment_type?: string;
    description?: string;
    requirements?: string;
    benefits?: string;
    published?: string;
    updated?: string;
    url?: string;
    shortlink?: string;
    application_url?: string;
    state?: string;
    isInternal?: boolean;
}

export function normalizeWorkable(job: WorkableJob, board: Board, scrapedAt: string) {
    if (job.isInternal || (job.state && job.state !== 'published')) return null;
    const urls = job.shortcode ? `https://apply.workable.com/${board.slug}/j/${job.shortcode}/` : undefined;
    const locations = [job.location, ...(job.locations ?? [])].flatMap((location) =>
        location && !location.hidden ? [locationLabel(location.city, location.region, location.country)] : [],
    );
    return normalize({
        id: job.shortcode ?? job.id, title: job.title, company: job.company,
        department: Array.isArray(job.department) ? job.department.join(', ') : job.department,
        locations, workplace: job.workplace || (job.remote ? 'remote' : null),
        employment: job.employment_type || (job.type === 'full' ? 'full time' : job.type === 'part' ? 'part time' : job.type),
        description: [job.description, job.requirements, job.benefits].filter(Boolean).join('\n\n'),
        posted: job.published, updated: job.updated, jobUrl: job.url || job.shortlink || urls,
        applyUrl: job.application_url || (urls ? `${urls}apply/` : undefined),
    }, board, scrapedAt);
}

export const workable: Provider = async function* ({ board, http, maxJobs, scrapedAt }) {
    const base = 'https://apply.workable.com/api';
    const seen = new Set<string>();
    let token: string | undefined;
    let count = 0;
    while (count < maxJobs) {
        const response = await http.json<{ results: WorkableJob[]; nextPage?: string | null; token?: string | null }>(
            `${base}/v3/accounts/${board.slug}/jobs`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query: '', location: [], department: [], worktype: [], remote: [], token }),
            },
        );
        const page = records(response.results, 'results').slice(0, maxJobs - count);
        for (const job of page) {
            if (job.isInternal || (job.state && job.state !== 'published')) continue;
            const detail = !job.description && job.shortcode
                ? await getDetail<WorkableJob>(http, `${base}/v2/accounts/${board.slug}/jobs/${idPath(job.shortcode)}`)
                : job;
            if (!detail) continue;
            const result = normalizeWorkable({ ...job, ...detail }, board, scrapedAt);
            if (result) yield result;
        }
        count += page.length;
        const next = response.nextPage ?? response.token;
        if (!page.length || !next || seen.has(next)) break;
        seen.add(next);
        token = next;
    }
};

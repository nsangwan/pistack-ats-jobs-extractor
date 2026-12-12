import { locationLabel, normalize, records, structuredSalary } from './common.js';
import type { Provider } from './common.js';
import type { Board } from '../types.js';

interface RecruiteeJob {
    id?: number;
    slug?: string;
    title: string;
    company_name?: string;
    department?: string;
    team?: string;
    employment_type?: string;
    employment_type_code?: string;
    experience_code?: string;
    city?: string;
    state_name?: string;
    country?: string;
    country_name?: string;
    location?: string;
    locations?: { city?: string; state?: string; state_name?: string; country?: string; country_name?: string }[];
    remote?: boolean;
    hybrid?: boolean;
    on_site?: boolean;
    workplace_type?: string;
    description?: string;
    requirements?: string;
    published_at?: string;
    created_at?: string;
    updated_at?: string;
    careers_url?: string;
    careers_apply_url?: string;
    status?: string;
    salary?: { min?: number; max?: number; currency?: string; period?: string };
}

export function normalizeRecruitee(job: RecruiteeJob, board: Board, scrapedAt: string, company?: string) {
    if (job.status && job.status !== 'published') return null;
    const location = (place: NonNullable<RecruiteeJob['locations']>[number]) =>
        locationLabel(place.city, place.state_name || place.state, place.country_name || place.country);
    const salary = job.salary;
    const fallback = job.slug ? `https://${board.slug}.recruitee.com/o/${job.slug}` : undefined;
    return normalize({
        id: job.id ?? job.slug, title: job.title, company: job.company_name ?? company, department: job.department, team: job.team,
        employment: job.employment_type || job.employment_type_code, seniority: job.experience_code, locations: [job.location || location(job), ...(job.locations ?? []).map(location)],
        workplace: job.workplace_type || (job.hybrid ? 'hybrid' : job.remote ? 'remote' : job.on_site ? 'onsite' : null),
        description: [job.description, job.requirements].filter(Boolean).join('\n\n'),
        salary: salary && structuredSalary(salary.min, salary.max, salary.currency, salary.period),
        posted: job.published_at ?? job.created_at, updated: job.updated_at,
        jobUrl: job.careers_url ?? fallback, applyUrl: job.careers_apply_url ?? (fallback ? `${fallback}/apply` : undefined),
    }, board, scrapedAt);
}

export const recruitee: Provider = async function* ({ board, http, maxJobs, scrapedAt }) {
    const response = await http.json<{ offers: RecruiteeJob[]; company?: { name?: string } }>(`https://${board.slug}.recruitee.com/api/offers/`);
    for (const job of records(response.offers, 'offers').slice(0, maxJobs)) {
        const result = normalizeRecruitee(job, board, scrapedAt, response.company?.name);
        if (result) yield result;
    }
};

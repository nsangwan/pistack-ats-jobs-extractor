import { getDetail, idPath, locationLabel, normalize, records } from './common.js';
import type { Provider } from './common.js';
import type { Board } from '../types.js';

interface SmartRecruitersJob {
    id: string;
    name: string;
    company?: { name?: string };
    department?: { label?: string; name?: string };
    function?: { label?: string };
    typeOfEmployment?: { label?: string; id?: string };
    experienceLevel?: { label?: string };
    location?: { city?: string; region?: string; country?: string; fullLocation?: string; remote?: boolean; hybrid?: boolean };
    releasedDate?: string;
    updatedDate?: string;
    postingUrl?: string;
    applyUrl?: string;
    visibility?: string;
    active?: boolean;
    jobAd?: { sections?: Record<string, { text?: string } | undefined> };
}

export function normalizeSmartRecruiters(job: SmartRecruitersJob, board: Board, scrapedAt: string) {
    if (job.active === false || (job.visibility && job.visibility !== 'PUBLIC')) return null;
    const location = job.location;
    const description = Object.values(job.jobAd?.sections ?? {}).map((section) => section?.text).filter(Boolean).join('\n\n');
    return normalize({
        id: job.id, title: job.name, company: job.company?.name,
        department: job.department?.label || job.department?.name || job.function?.label,
        employment: job.typeOfEmployment?.label || job.typeOfEmployment?.id, seniority: job.experienceLevel?.label,
        locations: [location?.fullLocation || locationLabel(location?.city, location?.region, location?.country)],
        workplace: location?.hybrid ? 'hybrid' : location?.remote ? 'remote'
            : location?.remote === false && location.hybrid === false ? 'onsite' : null,
        posted: job.releasedDate, updated: job.updatedDate, description,
        jobUrl: job.postingUrl || (job.id != null ? `https://jobs.smartrecruiters.com/${board.slug}/${job.id}` : undefined),
        applyUrl: job.applyUrl,
    }, board, scrapedAt);
}

export const smartrecruiters: Provider = async function* ({ board, http, maxJobs, scrapedAt }) {
    const base = `https://api.smartrecruiters.com/v1/companies/${board.slug}/postings`;
    for (let offset = 0; offset < maxJobs;) {
        const response = await http.json<{ content: SmartRecruitersJob[]; totalFound?: number }>(`${base}?limit=100&offset=${offset}`);
        const page = records(response.content, 'content').slice(0, maxJobs - offset);
        for (const job of page) {
            if (!job.id || (job.visibility && job.visibility !== 'PUBLIC')) continue;
            const detail = await getDetail<SmartRecruitersJob>(http, `${base}/${idPath(job.id)}`);
            if (!detail) continue;
            const result = normalizeSmartRecruiters({ ...job, ...detail }, board, scrapedAt);
            if (result) yield result;
        }
        offset += page.length;
        if (!page.length || (response.totalFound == null ? page.length < 100 : offset >= response.totalFound)) break;
    }
};

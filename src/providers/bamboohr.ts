import { htmlToText, parseSalary } from '../enrich.js';
import { getDetail, idPath, locationLabel, normalize, records } from './common.js';
import type { Provider } from './common.js';
import type { Board, Workplace } from '../types.js';

interface BambooLocation { city?: string; state?: string; province?: string; country?: string }
interface BambooJob {
    id?: string | number;
    jobOpeningName: string;
    companyName?: string;
    departmentLabel?: string;
    employmentType?: string;
    employmentStatusLabel?: string;
    minimumExperience?: string;
    location?: BambooLocation;
    atsLocation?: BambooLocation;
    isRemote?: boolean;
    workplaceType?: string;
    locationType?: string | number;
    datePosted?: string;
    updatedAt?: string;
    description?: string;
    compensation?: string;
    jobOpeningShareUrl?: string;
    applyUrl?: string;
}

const workplaceByCode: Record<string, Workplace> = { '0': 'onsite', '1': 'remote', '2': 'hybrid' };

export function normalizeBambooHr(job: BambooJob, board: Board, scrapedAt: string) {
    const location = (place?: BambooLocation) => locationLabel(place?.city, place?.state || place?.province, place?.country);
    const base = job.id != null ? `https://${board.slug}.bamboohr.com/careers/${job.id}` : undefined;
    const salary = parseSalary(htmlToText(job.compensation));
    return normalize({
        id: job.id, title: job.jobOpeningName, company: job.companyName, department: job.departmentLabel,
        employment: job.employmentType || job.employmentStatusLabel, seniority: job.minimumExperience,
        locations: [location(job.atsLocation) || location(job.location)],
        workplace: job.workplaceType || workplaceByCode[String(job.locationType)] || (job.isRemote === true ? 'remote' : null),
        posted: job.datePosted, updated: job.updatedAt, description: job.description,
        salary: salary.salaryRaw ? salary : null,
        jobUrl: job.jobOpeningShareUrl || base, applyUrl: job.applyUrl,
    }, board, scrapedAt);
}

export const bamboohr: Provider = async function* ({ board, http, maxJobs, scrapedAt }) {
    const base = `https://${board.slug}.bamboohr.com/careers`;
    const response = await http.json<{ result: BambooJob[] }>(`${base}/list`);
    for (const job of records(response.result, 'result').slice(0, maxJobs)) {
        if (job.id == null) continue;
        const detail = job.description ? job : (await getDetail<{ result?: { jobOpening?: BambooJob } }>(http,
            `${base}/${idPath(job.id)}/detail`))?.result?.jobOpening;
        if (!detail) continue;
        const result = normalizeBambooHr({ ...job, ...detail }, board, scrapedAt);
        if (result) yield result;
    }
};

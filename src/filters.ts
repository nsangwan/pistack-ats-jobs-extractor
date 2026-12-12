import type { ActorInput, NormalizedJob } from './types.js';

export function createFilter(input: ActorInput, now: number) {
    const lower = (values?: string[]) => (values ?? []).map((value) => value.toLowerCase());
    const keywords = lower(input.keywords);
    const excludes = lower(input.excludeKeywords);
    const locations = lower(input.locations);
    const departments = lower(input.departments);
    const seniority = new Set<string>(input.seniorityLevels);
    const earliest = input.postedWithinDays === undefined ? undefined : now - input.postedWithinDays * 86_400_000;
    const contains = (values: string[], search: string) => values.some((value) => search.includes(value));

    return (job: NormalizedJob): boolean => {
        const title = job.title.toLowerCase();
        const department = [job.department, job.team].filter(Boolean).join('\n').toLowerCase();
        if (contains(excludes, title)) return false;
        if (input.remoteOnly && !job.isRemote) return false;
        if (seniority.size && !seniority.has(job.seniority)) return false;
        if (departments.length && !contains(departments, department)) return false;
        if (locations.length && !locations.some((filter) =>
            [job.locationRaw, ...job.locations].some((place) => place?.toLowerCase().includes(filter)))) return false;
        if (earliest !== undefined && ![job.postedAt, job.updatedAt].some((value) => {
            const date = value ? Date.parse(value) : NaN;
            return date >= earliest && date <= now;
        })) return false;
        return keywords.length === 0 || contains(keywords, [title, department, job.descriptionText].join('\n').toLowerCase());
    };
}

function canonicalUrl(value: string): string {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) {
        if (/^(?:utm_.+|gh_src|lever-source|source|ref)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    // Fragments can contain job IDs on careers pages that use hash routing.
    return `${url.host}${url.pathname.replace(/\/$/, '')}${url.search}${url.hash}`;
}

export function createDeduplicator() {
    const ids = new Set<string>();
    const urls = new Set<string>();
    return (job: NormalizedJob): boolean => {
        const id = `${job.ats}:${job.companySlug.toLowerCase()}:${job.id.slice(job.ats.length + job.companySlug.length + 2)}`;
        const links = [canonicalUrl(job.jobUrl), canonicalUrl(job.applyUrl)];
        const isDuplicate = ids.has(id) || links.some((link) => urls.has(link));
        ids.add(id);
        for (const url of links) urls.add(url);
        return isDuplicate;
    };
}

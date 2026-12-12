import { classifySeniority, classifyWorkplace, htmlToText, normalizeEmploymentType, parseSalary, salaryPeriod } from '../enrich.js';
import { HttpError } from '../http.js';
import type { Http } from '../http.js';
import type { Board, NormalizedJob, Salary } from '../types.js';

export interface ProviderContext {
    board: Board;
    http: Http;
    maxJobs: number;
    scrapedAt: string;
}

export type Provider = (context: ProviderContext) => AsyncIterable<NormalizedJob>;

export interface RawJob {
    id?: string | number | null;
    title?: string | null;
    company?: string | null;
    department?: string | null;
    team?: string | null;
    employment?: string | null;
    seniority?: string | null;
    locations?: (string | null | undefined)[];
    workplace?: string | null;
    description?: string | null;
    salary?: Salary | null;
    posted?: string | number | null;
    updated?: string | number | null;
    jobUrl?: string | null;
    applyUrl?: string | null;
}

function date(value: string | number | null | undefined): string | null {
    if (!value) return null;
    const result = new Date(value);
    return Number.isNaN(result.getTime()) ? null : result.toISOString();
}

function link(value: string | null | undefined): string | null {
    if (!value) return null;
    try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch {
        return null;
    }
}

export function normalize(raw: RawJob, board: Board, scrapedAt: string): NormalizedJob | null {
    const title = raw.title?.trim();
    const jobUrl = link(raw.jobUrl) ?? link(raw.applyUrl);
    if (raw.id == null || String(raw.id).trim() === '' || !title || !jobUrl) return null;
    const descriptionText = htmlToText(raw.description);
    const locations = [...new Map((raw.locations ?? []).filter((value): value is string => Boolean(value?.trim()))
        .map((value) => [value.trim().toLowerCase(), value.trim()])).values()];
    const locationRaw = locations[0] ?? null;
    const workplaceType = classifyWorkplace(raw.workplace ?? null, [title, ...locations].join('\n'), descriptionText);
    const titleSeniority = classifySeniority(title);
    return {
        id: `${board.ats}:${board.slug}:${raw.id}`,
        ats: board.ats,
        companySlug: board.slug,
        companyName: raw.company?.trim() || board.slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
        title,
        department: raw.department?.trim() || null,
        team: raw.team?.trim() || null,
        employmentType: normalizeEmploymentType(raw.employment ?? '', title),
        locationRaw,
        locations,
        workplaceType,
        isRemote: workplaceType === 'remote',
        seniority: titleSeniority === 'unknown' ? classifySeniority((raw.seniority ?? '').replace(/_/g, ' ')) : titleSeniority,
        ...(raw.salary ?? parseSalary(descriptionText, true)),
        postedAt: date(raw.posted),
        updatedAt: date(raw.updated),
        applyUrl: link(raw.applyUrl) ?? jobUrl,
        jobUrl,
        descriptionText,
        scrapedAt,
    };
}

export function records<T>(value: T[], field: string): T[] {
    if (!Array.isArray(value)) throw new Error(`Invalid ATS response: expected an array at ${field}`);
    return value.filter((row) => row != null && typeof row === 'object');
}

export function idPath(id: string | number): string {
    // Only accept a single opaque path segment and exclude URL dot segments.
    const value = String(id);
    if (!/^[a-z0-9_-]+$/i.test(value)) throw new Error('Invalid ATS posting ID');
    return value;
}

export async function getDetail<T>(http: Http, url: string): Promise<T | null> {
    try {
        return await http.json<T>(url);
    } catch (error) {
        if (error instanceof HttpError && [404, 410].includes(error.status)) return null;
        throw error;
    }
}

export function locationLabel(...parts: (string | null | undefined)[]): string {
    return [...new Set(parts.filter(Boolean))].join(', ');
}

export function structuredSalary(min?: number | null, max?: number | null, currency?: string | null, period?: string | null, raw?: string | null): Salary | null {
    const a = typeof min === 'number' && Number.isFinite(min) ? min : null;
    const b = typeof max === 'number' && Number.isFinite(max) ? max : null;
    if (a === null && b === null) return null;
    const unit = currency?.trim().toUpperCase() || null;
    const salaryMin = a !== null && b !== null ? Math.min(a, b) : a ?? b;
    const salaryMax = a !== null && b !== null ? Math.max(a, b) : b ?? a;
    return {
        salaryMin,
        salaryMax,
        salaryCurrency: unit,
        salaryPeriod: salaryPeriod(period),
        salaryRaw: raw || [unit, salaryMin === salaryMax ? salaryMin : `${salaryMin}–${salaryMax}`, period].filter((v) => v != null).join(' '),
    };
}

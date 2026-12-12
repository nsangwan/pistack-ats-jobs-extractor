export const ATS = ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'bamboohr'] as const;
export type Ats = typeof ATS[number];

export const SENIORITY = ['intern', 'junior', 'mid', 'senior', 'staff', 'lead', 'manager', 'director', 'vp', 'c_level'] as const;
export type Seniority = typeof SENIORITY[number] | 'unknown';
export type Workplace = 'remote' | 'hybrid' | 'onsite' | 'unknown';
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern' | 'temporary' | 'other';

export interface Board {
    ats: Ats;
    slug: string;
    region?: 'eu';
}

export interface ActorInput {
    targets: string[];
    keywords?: string[];
    excludeKeywords?: string[];
    locations?: string[];
    remoteOnly: boolean;
    departments?: string[];
    seniorityLevels?: Exclude<Seniority, 'unknown'>[];
    postedWithinDays?: number;
    includeDescription: boolean;
    maxJobsPerCompany: number;
    maxTotalJobs: number;
    concurrency: number;
}

export interface Salary {
    salaryMin: number | null;
    salaryMax: number | null;
    salaryCurrency: string | null;
    salaryPeriod: 'year' | 'month' | 'hour' | 'unknown';
    salaryRaw: string | null;
}

export interface NormalizedJob extends Salary {
    id: string;
    ats: Ats;
    companySlug: string;
    companyName: string;
    title: string;
    department: string | null;
    team: string | null;
    employmentType: EmploymentType;
    locationRaw: string | null;
    locations: string[];
    workplaceType: Workplace;
    isRemote: boolean;
    seniority: Seniority;
    postedAt: string | null;
    updatedAt: string | null;
    applyUrl: string;
    jobUrl: string;
    descriptionText: string | null;
    scrapedAt: string;
}

export interface TargetSummary {
    target: string;
    board?: Board;
    status: 'processed' | 'failed' | 'skipped';
    warning?: string;
    jobsFetched: number;
    jobsFiltered: number;
    jobsPushed: number;
}

export interface RunSummary {
    targets: TargetSummary[];
    targetsProcessed: number;
    targetsFailed: number;
    targetsSkipped: number;
    jobsFetched: number;
    jobsFiltered: number;
    jobsPushed: number;
    stopReason: 'completed' | 'charge_limit' | 'max_total_jobs' | 'error';
    elapsedMs: number;
}

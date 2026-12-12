import { describe, expect, it } from 'vitest';
import { HttpError } from '../src/http.js';
import { providers } from '../src/providers/index.js';
import { normalizeGreenhouse } from '../src/providers/greenhouse.js';
import { normalizeLever } from '../src/providers/lever.js';
import { normalizeAshby } from '../src/providers/ashby.js';
import { normalizeSmartRecruiters } from '../src/providers/smartrecruiters.js';
import { normalizeWorkable } from '../src/providers/workable.js';
import { normalizeRecruitee } from '../src/providers/recruitee.js';
import { normalizeBambooHr } from '../src/providers/bamboohr.js';
import type { Ats, NormalizedJob } from '../src/types.js';
import type { Http } from '../src/http.js';
import { ashbyJob, bambooJob, greenhouseJob, leverJob, mockHttp, recruiteeJob, scrapedAt, smartJob, workableJob } from './fixtures.js';

const board = <T extends Ats>(ats: T) => ({ ats, slug: 'example' });

describe('provider normalization', () => {
    it('normalizes escaped Greenhouse content, metadata, and separate timestamps', () => {
        expect(normalizeGreenhouse(greenhouseJob, board('greenhouse'), scrapedAt)).toMatchObject({
            id: 'greenhouse:example:1001', companyName: 'Example Labs', workplaceType: 'hybrid', isRemote: false,
            seniority: 'senior', employmentType: 'full_time', department: 'Engineering', locations: ['New York, NY'],
            salaryMin: 155000, salaryMax: 190000, salaryCurrency: 'USD', salaryPeriod: 'year',
            descriptionText: expect.stringContaining('Build data systems.'), postedAt: '2026-07-05T12:00:00.000Z',
            updatedAt: '2026-07-08T12:00:00.000Z', jobUrl: greenhouseJob.absolute_url, applyUrl: greenhouseJob.absolute_url, scrapedAt,
        });
    });

    it('normalizes Lever category fields, structured salary, and lists', () => {
        expect(normalizeLever(leverJob, board('lever'), scrapedAt)).toMatchObject({
            ats: 'lever', companyName: 'Example', salaryMin: 60, salaryMax: 90, salaryCurrency: 'GBP', salaryPeriod: 'hour',
            locations: ['London', 'Paris'], employmentType: 'contract', team: 'Developer Tools', seniority: 'staff', workplaceType: 'remote',
            descriptionText: expect.stringContaining('- Git & Linux'), postedAt: '2026-07-05T12:00:00.000Z',
            jobUrl: leverJob.hostedUrl, applyUrl: leverJob.applyUrl,
        });
    });

    it('normalizes Ashby without an id and excludes unlisted jobs', () => {
        expect(normalizeAshby(ashbyJob, board('ashby'), scrapedAt, 'Example Labs')).toMatchObject({
            id: 'ashby:example:ashby-id', companyName: 'Example Labs', workplaceType: 'hybrid',
            seniority: 'intern', employmentType: 'intern', locations: ['Berlin', 'Amsterdam'],
            salaryMin: 2000, salaryMax: 2800, salaryCurrency: 'EUR', salaryPeriod: 'month',
        });
        expect(normalizeAshby({ ...ashbyJob, isListed: false }, board('ashby'), scrapedAt)).toBeNull();
    });

    it('normalizes SmartRecruiters listing and detail fields', () => {
        expect(normalizeSmartRecruiters(smartJob, board('smartrecruiters'), scrapedAt)).toMatchObject({
            title: 'Product Analyst', companyName: 'Example Labs', department: 'Analytics', employmentType: 'full_time',
            locations: ['Austin, TX, US'], seniority: 'junior', isRemote: true, applyUrl: smartJob.applyUrl,
            descriptionText: expect.stringContaining('- SQL'), postedAt: '2026-07-05T15:30:00.000Z',
        });
    });

    it('normalizes Workable locations, shortcodes, and employment flags', () => {
        expect(normalizeWorkable(workableJob, board('workable'), scrapedAt)).toMatchObject({
            id: 'workable:example:A123456B', department: 'Revenue', workplaceType: 'onsite', seniority: 'manager',
            locations: ['Prague, Czechia', 'Brno, Czechia'], employmentType: 'full_time', applyUrl: expect.stringMatching(/A123456B\/apply\/$/),
        });
        expect(normalizeWorkable({ ...workableJob, isInternal: true }, board('workable'), scrapedAt)).toBeNull();
    });

    it('normalizes Recruitee location, links, and employment type', () => {
        expect(normalizeRecruitee(recruiteeJob, board('recruitee'), scrapedAt, 'Example Labs')).toMatchObject({
            id: 'recruitee:example:232', companyName: 'Example Labs', workplaceType: 'hybrid', employmentType: 'part_time',
            locations: ['Amsterdam, Netherlands', 'Rotterdam, Netherlands'], applyUrl: recruiteeJob.careers_apply_url,
            postedAt: '2026-07-08T11:00:00.000Z', salaryMin: null, salaryMax: null, updatedAt: null,
        });
    });

    it('normalizes BambooHR list and detail fields', () => {
        expect(normalizeBambooHr(bambooJob, board('bamboohr'), scrapedAt)).toMatchObject({
            id: 'bamboohr:example:35', department: 'Infrastructure', employmentType: 'full_time', isRemote: true,
            salaryMin: 120000, salaryMax: 140000, salaryCurrency: 'USD', postedAt: '2026-07-05T00:00:00.000Z',
        });
    });

    it('omits listings without a title or external ID', () => {
        expect(normalizeGreenhouse({ ...greenhouseJob, title: '' }, board('greenhouse'), scrapedAt)).toBeNull();
        expect(normalizeAshby({ ...ashbyJob, jobUrl: 'https://jobs.ashbyhq.com/example/' }, board('ashby'), scrapedAt)).toBeNull();
    });
});

async function collect(ats: Ats, http: Http, maxJobs: number, region?: 'eu') {
    const jobs: NormalizedJob[] = [];
    for await (const job of providers[ats]({ board: { ...board(ats), region }, http, maxJobs, scrapedAt })) jobs.push(job);
    return jobs;
}

describe('provider HTTP contracts', () => {
    it('uses the Greenhouse Job Board API for EU board URLs and applies the company cap', async () => {
        const http = mockHttp(() => ({ jobs: [greenhouseJob, { ...greenhouseJob, id: 1002 }] }));
        expect(await collect('greenhouse', http, 1, 'eu')).toHaveLength(1);
        expect(http.json).toHaveBeenCalledExactlyOnceWith('https://boards-api.greenhouse.io/v1/boards/example/jobs?content=true');
    });

    it('falls back to Lever EU only on a global 404', async () => {
        const http = mockHttp((url) => {
            if (url.includes('//api.lever.co')) throw new HttpError(404, new URL(url));
            return [leverJob];
        });
        expect(await collect('lever', http, 1)).toHaveLength(1);
        expect(http.json).toHaveBeenNthCalledWith(2, 'https://api.eu.lever.co/v0/postings/example?mode=json');
    });

    it('requests compensation from Ashby and skips unlisted jobs before the cap', async () => {
        const http = mockHttp(() => ({ jobs: [{ ...ashbyJob, isListed: false }, ashbyJob] }));
        expect(await collect('ashby', http, 1)).toHaveLength(1);
        expect(http.json).toHaveBeenCalledExactlyOnceWith('https://api.ashbyhq.com/posting-api/job-board/example?includeCompensation=true');
    });

    it('advances SmartRecruiters offsets, loads job details, and stops at the company cap', async () => {
        const http = mockHttp((url) => {
            if (url.endsWith('offset=0')) return { content: [smartJob], totalFound: 3 };
            if (url.endsWith('offset=1')) return { content: [{ ...smartJob, id: '2' }, { ...smartJob, id: '3' }], totalFound: 3 };
            return { ...smartJob, id: url.split('/').pop() };
        });
        expect(await collect('smartrecruiters', http, 2)).toHaveLength(2);
        expect(http.json).toHaveBeenCalledTimes(4);
        expect(http.json).toHaveBeenNthCalledWith(3, 'https://api.smartrecruiters.com/v1/companies/example/postings?limit=100&offset=1');
        expect(http.json).toHaveBeenNthCalledWith(4, 'https://api.smartrecruiters.com/v1/companies/example/postings/2');
    });

    it('POSTs Workable pagination tokens and loads detail from shortcodes', async () => {
        const tokens: (string | undefined)[] = [];
        const http = mockHttp((url, init) => {
            if (init?.method !== 'POST') {
                expect(url).toBe('https://apply.workable.com/api/v2/accounts/example/jobs/A123456B');
                return workableJob;
            }
            const body = JSON.parse(String(init.body));
            expect(body).toMatchObject({ query: '', location: [], department: [], worktype: [], remote: [] });
            tokens.push(body.token);
            return body.token
                ? { results: [{ ...workableJob, shortcode: 'B2' }], nextPage: 'page-2' }
                : { results: [{ ...workableJob, description: undefined }], nextPage: 'page-2' };
        });
        expect(await collect('workable', http, 10)).toHaveLength(2);
        expect(tokens).toEqual([undefined, 'page-2']);
    });

    it('requests the Recruitee public offer feed', async () => {
        const http = mockHttp(() => ({ offers: [recruiteeJob], company: { name: 'Example Labs' } }));
        expect(await collect('recruitee', http, 1)).toHaveLength(1);
        expect(http.json).toHaveBeenCalledExactlyOnceWith('https://example.recruitee.com/api/offers/');
    });

    it('fetches BambooHR details for capped listings and skips withdrawn jobs', async () => {
        const http = mockHttp((url) => {
            if (url.endsWith('/list')) return { result: [
                { ...bambooJob, id: '34', description: undefined }, { ...bambooJob, description: undefined }, { ...bambooJob, id: '36' },
            ] };
            if (url.endsWith('/34/detail')) throw new HttpError(410, new URL(url));
            return { result: { jobOpening: { description: bambooJob.description, datePosted: bambooJob.datePosted } } };
        });
        expect(await collect('bamboohr', http, 2)).toMatchObject([{ id: 'bamboohr:example:35', descriptionText: 'Support customers.' }]);
        expect(http.json).toHaveBeenCalledTimes(3);
    });
});

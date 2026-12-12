import { expect, it } from 'vitest';
import inputSchema from '../.actor/input_schema.json' with { type: 'json' };
import { createDeduplicator, createFilter } from '../src/filters.js';
import { parseInput } from '../src/input.js';
import { normalizeGreenhouse } from '../src/providers/greenhouse.js';
import type { ActorInput, NormalizedJob } from '../src/types.js';
import { greenhouseJob, scrapedAt } from './fixtures.js';

const job = normalizeGreenhouse(greenhouseJob, { ats: 'greenhouse', slug: 'example' }, scrapedAt)!;
const now = Date.parse(scrapedAt);
const match = (input: Partial<ActorInput>, item: Partial<NormalizedJob> = {}) =>
    createFilter(parseInput(input), now)({ ...job, ...item });

it('matches any included keyword in title, department/team, or description', () => {
    expect(match({ keywords: ['missing', 'PLATFORM'] })).toBe(true);
    expect(match({ keywords: ['engineering'] })).toBe(true);
    expect(match({ keywords: ['data systems'] })).toBe(true);
    expect(match({ keywords: ['product'] }, { team: 'Product Infrastructure' })).toBe(true);
    expect(match({ keywords: ['missing'] })).toBe(false);
});

it('excludes title matches and combines active filters', () => {
    expect(match({ keywords: ['platform'], excludeKeywords: ['senior'] })).toBe(false);
    expect(match({ excludeKeywords: ['data systems'], locations: ['new york'], departments: ['engineering'], seniorityLevels: ['senior'] })).toBe(true);
    expect(match({ locations: ['ny'], seniorityLevels: ['junior'] })).toBe(false);
    expect(match({ departments: ['security'] }, { team: 'Product Security' })).toBe(true);
    expect(match({ locations: ['london'] }, { locations: ['New York', 'London'] })).toBe(true);
    expect(match({ remoteOnly: true })).toBe(false);
    expect(match({ remoteOnly: true }, { isRemote: true })).toBe(true);
});

it('uses posting or update dates, including the boundary, and rejects missing dates', () => {
    expect(match({ postedWithinDays: 2 })).toBe(true);
    expect(match({ postedWithinDays: 1 })).toBe(false);
    expect(match({ postedWithinDays: 2 }, { updatedAt: null })).toBe(false);
    expect(match({ postedWithinDays: 2 }, { updatedAt: null, postedAt: job.updatedAt })).toBe(true);
    expect(match({ postedWithinDays: 2 }, { updatedAt: null, postedAt: '2027-01-01T00:00:00Z' })).toBe(false);
});

it('deduplicates IDs and shared URLs while preserving job-specific parameters', () => {
    const isDuplicate = createDeduplicator();
    expect(isDuplicate(job)).toBe(false);
    expect(isDuplicate({ ...job, id: 'greenhouse:EXAMPLE:1001', companySlug: 'EXAMPLE' })).toBe(true);
    expect(isDuplicate({ ...job, id: 'greenhouse:example:2', jobUrl: job.jobUrl + '/?utm_source=ads' })).toBe(true);
    expect(isDuplicate({ ...job, id: 'greenhouse:example:3', jobUrl: job.jobUrl + '?gh_jid=3', applyUrl: job.applyUrl + '?gh_jid=3' })).toBe(false);
});

it('uses the Store defaults and validates bounds and types locally', () => {
    const defaulted = parseInput(null);
    for (const key of Object.keys(defaulted) as (keyof ActorInput)[]) {
        const field = inputSchema.properties[key];
        if ('default' in field) expect(defaulted[key]).toEqual(field.default);
    }
    expect(() => parseInput({ targets: [] })).toThrow('at least one target');
    expect(() => parseInput({ concurrency: 21 })).toThrow('between 1 and 20');
    expect(() => parseInput({ maxJobsPerCompany: 5001 })).toThrow('between 1 and 5000');
    expect(() => parseInput({ maxTotalJobs: 0 })).toThrow('between 1 and 50000');
    expect(() => parseInput({ postedWithinDays: 1.5 })).toThrow('must be an integer');
    expect(() => parseInput({ remoteOnly: 'yes' })).toThrow('must be a boolean');
    expect(() => parseInput({ seniorityLevels: ['unknown'] })).toThrow('seniorityLevels');
});

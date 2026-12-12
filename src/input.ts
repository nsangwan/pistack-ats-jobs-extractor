import { SENIORITY } from './types.js';
import type { ActorInput } from './types.js';

const DEFAULT_TARGETS = ['greenhouse:stripe', 'ashby:linear', 'lever:spotify'];

export function parseInput(raw: unknown): ActorInput {
    if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) throw new Error('Input must be an object');
    const input = (raw ?? {}) as Record<string, unknown>;
    function strings(key: string): string[] | undefined {
        const value = input[key];
        if (value === undefined) return undefined;
        if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !item.trim())) {
            throw new Error(`${key} must be an array of non-empty strings`);
        }
        return value.map((item: string) => item.trim());
    }
    function integer(key: string, min: number, max = Number.MAX_SAFE_INTEGER): number | undefined {
        const value = input[key];
        if (value === undefined) return undefined;
        if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
            throw new Error(`${key} must be an integer between ${min} and ${max}`);
        }
        return value;
    }
    function bool(key: string, fallback: boolean): boolean {
        const value = input[key];
        if (value === undefined) return fallback;
        if (typeof value !== 'boolean') throw new Error(`${key} must be a boolean`);
        return value;
    }
    const targets = strings('targets') ?? DEFAULT_TARGETS.slice();
    if (targets.length === 0) throw new Error('targets must contain at least one target');
    const seniorityLevels = strings('seniorityLevels');
    if (seniorityLevels?.some((level) => !(SENIORITY as readonly string[]).includes(level))) {
        throw new Error(`seniorityLevels must contain values from: ${SENIORITY.join(', ')}`);
    }
    return {
        targets,
        keywords: strings('keywords'),
        excludeKeywords: strings('excludeKeywords'),
        locations: strings('locations'),
        remoteOnly: bool('remoteOnly', false),
        departments: strings('departments'),
        seniorityLevels: seniorityLevels as ActorInput['seniorityLevels'],
        postedWithinDays: integer('postedWithinDays', 1),
        includeDescription: bool('includeDescription', true),
        maxJobsPerCompany: integer('maxJobsPerCompany', 1, 5000) ?? 500,
        maxTotalJobs: integer('maxTotalJobs', 1, 50000) ?? 2000,
        concurrency: integer('concurrency', 1, 20) ?? 5,
    };
}

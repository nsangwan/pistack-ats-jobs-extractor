import { expect, it, vi } from 'vitest';
import { parseInput } from '../src/input.js';
import { JOB_EVENT, run } from '../src/run.js';
import type { Billing } from '../src/run.js';
import type { NormalizedJob } from '../src/types.js';
import { greenhouseJob, mockHttp, smartJob } from './fixtures.js';

const noLimit = { eventChargeLimitReached: false, chargeableWithinLimit: {} };

function mockBilling() {
    return {
        chargeStart: vi.fn<Billing['chargeStart']>().mockResolvedValue(noLimit),
        pushJobs: vi.fn<Billing['pushJobs']>(async (jobs) => ({ ...noLimit, pushedCount: jobs.length })),
        saveSummary: vi.fn<Billing['saveSummary']>().mockResolvedValue(undefined),
    };
}

function greenhouseJobs(count: number) {
    return { jobs: Array.from({ length: count }, (_, index) => ({
        ...greenhouseJob, id: index + 1, absolute_url: `https://job-boards.greenhouse.io/example/jobs/${index + 1}`,
    })) };
}

it('charges startup once and stops before creating an HTTP client if startup reaches the limit', async () => {
    const billing = mockBilling();
    billing.chargeStart.mockResolvedValueOnce({ ...noLimit, eventChargeLimitReached: true });
    const makeHttp = vi.fn();
    const summary = await run(parseInput({ targets: ['greenhouse:example'] }), billing, makeHttp);
    expect(billing.chargeStart).toHaveBeenCalledTimes(1);
    expect(makeHttp).not.toHaveBeenCalled();
    expect(billing.pushJobs).not.toHaveBeenCalled();
    expect(summary).toMatchObject({ stopReason: 'charge_limit', targetsSkipped: 1, jobsPushed: 0 });
    expect(billing.saveSummary).toHaveBeenCalledExactlyOnceWith(summary);
});

it('does not fetch if the startup charge leaves no capacity for a job event', async () => {
    const billing = mockBilling();
    billing.chargeStart.mockResolvedValueOnce({ ...noLimit, chargeableWithinLimit: { [JOB_EVENT]: 0 } });
    const makeHttp = vi.fn();
    expect((await run(parseInput(null), billing, makeHttp)).stopReason).toBe('charge_limit');
    expect(makeHttp).not.toHaveBeenCalled();
});

it('uses remaining budget to stop before fetching another posting detail or page', async () => {
    const billing = mockBilling();
    billing.chargeStart.mockResolvedValueOnce({ ...noLimit, chargeableWithinLimit: { [JOB_EVENT]: 1 } });
    billing.pushJobs.mockResolvedValueOnce({ ...noLimit, eventChargeLimitReached: true, pushedCount: 1 });
    const http = mockHttp((url) => url.includes('?limit=')
        ? { content: [smartJob, { ...smartJob, id: 'next' }], totalFound: 150 } : smartJob);
    const summary = await run(parseInput({ targets: ['smartrecruiters:example', 'greenhouse:later'], concurrency: 1 }), billing, () => http);
    expect(http.json).toHaveBeenCalledTimes(2);
    expect(billing.pushJobs).toHaveBeenCalledWith([expect.objectContaining({ id: `smartrecruiters:example:${smartJob.id}` })]);
    expect(summary).toMatchObject({ stopReason: 'charge_limit', jobsFetched: 1, jobsPushed: 1, targetsSkipped: 1 });
});

it('accounts for a partial batch and cancels in-flight requests before scheduling more targets', async () => {
    const billing = mockBilling();
    billing.pushJobs.mockResolvedValueOnce({ ...noLimit, eventChargeLimitReached: true, pushedCount: 2 });
    let httpSignal: AbortSignal;
    const http = mockHttp(async (url) => {
        if (url.includes('/waiting/')) {
            await new Promise<void>((_resolve, reject) => {
                httpSignal.addEventListener('abort', () => reject(httpSignal.reason), { once: true });
            });
        }
        return greenhouseJobs(25);
    });
    const summary = await run(parseInput({
        targets: ['greenhouse:example', 'greenhouse:waiting', 'greenhouse:untouched'],
        concurrency: 2,
    }), billing, (signal) => {
        httpSignal = signal;
        return http;
    });
    expect(http.json).toHaveBeenCalledTimes(2);
    expect(billing.pushJobs.mock.calls[0][0]).toHaveLength(20);
    expect(billing.pushJobs).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ stopReason: 'charge_limit', jobsPushed: 2, targetsProcessed: 1, targetsSkipped: 2 });
});

it('deduplicates identical board aliases, applies both caps, and strips descriptions after filtering', async () => {
    const billing = mockBilling();
    const http = mockHttp(() => greenhouseJobs(15));
    const summary = await run(parseInput({
        targets: ['greenhouse:example', 'https://boards.greenhouse.io/example', 'greenhouse:other'],
        concurrency: 1, maxJobsPerCompany: 2, maxTotalJobs: 2, keywords: ['data systems'], includeDescription: false,
    }), billing, () => http);
    expect(summary).toMatchObject({ stopReason: 'max_total_jobs', jobsFetched: 2, jobsPushed: 2, targetsSkipped: 2 });
    expect(http.json).toHaveBeenCalledTimes(1);
    expect(billing.pushJobs.mock.calls[0][0].map((job: NormalizedJob) => job.descriptionText)).toEqual([null, null]);
});

it('reports failed discoveries, avoids duplicate fetches, and keeps processing separate targets', async () => {
    const billing = mockBilling();
    const http = mockHttp((url) => {
        if (url.includes('/another/')) return { jobs: [
            greenhouseJob,
            { ...greenhouseJob, id: 7, title: 'Project Manager', absolute_url: 'https://example.com/job/7' },
        ] };
        return { jobs: [greenhouseJob] };
    });
    const summary = await run(parseInput({
        targets: ['example.com/careers', 'greenhouse:example', 'https://boards.greenhouse.io/EXAMPLE', 'greenhouse:another'],
        excludeKeywords: ['manager'], concurrency: 1,
    }), billing, () => http);
    expect(summary).toMatchObject({ jobsFetched: 3, jobsFiltered: 2, jobsPushed: 1, targetsFailed: 1, targetsSkipped: 1, targetsProcessed: 2 });
    expect(summary.targets[0].warning).toContain('No supported ATS detected');
    expect(summary.targets[2].warning).toBe('Duplicate ATS board');
    expect(http.json).toHaveBeenCalledTimes(2);
});

it('propagates storage failures after persisting a run summary', async () => {
    const billing = mockBilling();
    billing.pushJobs.mockRejectedValueOnce(new Error('Dataset unavailable'));
    const http = mockHttp(() => greenhouseJobs(1));
    await expect(run(parseInput({ targets: ['greenhouse:example'] }), billing, () => http)).rejects.toThrow('Dataset unavailable');
    expect(billing.saveSummary).toHaveBeenCalledWith(expect.objectContaining({ stopReason: 'error', jobsPushed: 0 }));
});

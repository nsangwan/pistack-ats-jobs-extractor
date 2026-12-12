import { discover } from './discovery.js';
import { createDeduplicator, createFilter } from './filters.js';
import { createHttp } from './http.js';
import type { Http } from './http.js';
import { providers } from './providers/index.js';
import type { ActorInput, NormalizedJob, RunSummary, TargetSummary } from './types.js';

export const START_EVENT = 'actor-start';
export const JOB_EVENT = 'job-extracted';
const BATCH_SIZE = 20;

interface ChargeStatus {
    eventChargeLimitReached: boolean;
    chargeableWithinLimit: Record<string, number>;
}

export interface Billing {
    chargeStart(): Promise<ChargeStatus>;
    pushJobs(jobs: NormalizedJob[]): Promise<ChargeStatus & { pushedCount: number }>;
    saveSummary(summary: RunSummary): Promise<void>;
}

export async function run(input: ActorInput, billing: Billing, makeHttp: (signal: AbortSignal) => Http = createHttp): Promise<RunSummary> {
    const start = Date.now();
    const controller = new AbortController();
    const matches = createFilter(input, start);
    const isDuplicate = createDeduplicator();
    const seenBoards = new Map<string, Promise<boolean>>();
    const targets: TargetSummary[] = input.targets.map((target) => ({
        target, status: 'skipped', jobsFetched: 0, jobsFiltered: 0, jobsPushed: 0,
    }));
    let stopReason: RunSummary['stopReason'] = 'completed';
    let pushed = 0;
    let nextTarget = 0;
    let remainingCharge = Infinity;
    let failure: unknown;
    let queue = Promise.resolve();

    function stop(reason: RunSummary['stopReason']) {
        stopReason = reason;
        controller.abort();
    }

    function flush(batch: NormalizedJob[], target: TargetSummary): Promise<void> {
        // Serialize dataset writes so the cap, deduplication and charge result are applied once.
        queue = queue.then(async () => {
            if (controller.signal.aborted) return;
            const eligible: NormalizedJob[] = [];
            const limit = Math.min(input.maxTotalJobs - pushed, remainingCharge);
            for (const job of batch) {
                if (eligible.length >= limit) break;
                if (isDuplicate(job)) {
                    target.jobsFiltered++;
                } else {
                    eligible.push(input.includeDescription ? job : { ...job, descriptionText: null });
                }
            }
            if (!eligible.length) return;
            const result = await billing.pushJobs(eligible);
            target.jobsPushed += result.pushedCount;
            pushed += result.pushedCount;
            remainingCharge = result.chargeableWithinLimit[JOB_EVENT] ?? Infinity;
            if (result.eventChargeLimitReached || remainingCharge === 0 || result.pushedCount < eligible.length) stop('charge_limit');
            else if (pushed >= input.maxTotalJobs) stop('max_total_jobs');
        }).catch((error: unknown) => {
            failure = error;
            stop('error');
        });
        return queue;
    }

    async function processTarget(target: TargetSummary, http: Http) {
        let batch: NormalizedJob[] = [];
        let finishBoard: (() => void) | undefined;
        try {
            const board = await discover(target.target, http);
            controller.signal.throwIfAborted();
            target.board = board;
            const key = `${board.ats}:${board.slug.toLowerCase()}:${board.ats === 'lever' ? board.region ?? '' : ''}`;
            // Give an alias a chance to retry a board if its first target failed.
            while (seenBoards.has(key)) {
                if (await seenBoards.get(key)) {
                    target.warning = 'Duplicate ATS board';
                    return;
                }
                controller.signal.throwIfAborted();
            }
            seenBoards.set(key, new Promise((resolve) => {
                finishBoard = () => {
                    const completed = target.status === 'processed';
                    if (!completed) seenBoards.delete(key);
                    resolve(completed);
                };
            }));
            for await (const job of providers[board.ats]({
                board, http, maxJobs: input.maxJobsPerCompany, scrapedAt: new Date(start).toISOString(),
            })) {
                target.jobsFetched++;
                if (controller.signal.aborted) break;
                if (!matches(job)) {
                    target.jobsFiltered++;
                    continue;
                }
                batch.push(job);
                if (batch.length >= Math.min(BATCH_SIZE, input.maxTotalJobs - pushed, remainingCharge)) {
                    await flush(batch, target);
                    batch = [];
                    if (controller.signal.aborted) break;
                }
            }
            if (batch.length) await flush(batch, target);
            if (!target.jobsFetched && controller.signal.aborted) return;
            target.status = 'processed';
        } catch (error) {
            if (!controller.signal.aborted) {
                if (batch.length) await flush(batch, target);
                target.status = 'failed';
                target.warning = error instanceof Error ? error.message : String(error);
            } else if (target.jobsFetched) {
                target.status = 'processed';
            }
        } finally {
            finishBoard?.();
        }
    }

    async function worker(http: Http) {
        while (!controller.signal.aborted && nextTarget < targets.length) {
            await processTarget(targets[nextTarget++], http);
        }
    }

    try {
        const openingCharge = await billing.chargeStart();
        remainingCharge = openingCharge.chargeableWithinLimit[JOB_EVENT] ?? Infinity;
        if (openingCharge.eventChargeLimitReached || remainingCharge === 0) {
            stop('charge_limit');
        } else {
            const http = makeHttp(controller.signal);
            await Promise.all(Array.from({ length: Math.min(input.concurrency, targets.length) }, () => worker(http)));
        }
    } catch (error) {
        failure = error;
        stop('error');
    }

    for (const target of targets) {
        if (target.status === 'skipped' && !target.warning) target.warning = `Run stopped: ${stopReason}`;
    }
    const summary: RunSummary = {
        targets,
        targetsProcessed: targets.filter((target) => target.status === 'processed').length,
        targetsFailed: targets.filter((target) => target.status === 'failed').length,
        targetsSkipped: targets.filter((target) => target.status === 'skipped').length,
        jobsFetched: targets.reduce((total, target) => total + target.jobsFetched, 0),
        jobsFiltered: targets.reduce((total, target) => total + target.jobsFiltered, 0),
        jobsPushed: pushed,
        stopReason,
        elapsedMs: Date.now() - start,
    };
    await billing.saveSummary(summary);
    if (failure !== undefined) throw failure;
    return summary;
}

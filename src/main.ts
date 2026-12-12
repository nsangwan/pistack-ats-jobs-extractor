import { Actor, log } from 'apify';
import { parseInput } from './input.js';
import { JOB_EVENT, START_EVENT, run } from './run.js';

await Actor.main(async () => {
    const input = parseInput(await Actor.getInput());
    const charging = Actor.getChargingManager();
    const { isPayPerEvent } = charging.getPricingInfo();
    const summary = await run(input, {
        async chargeStart() {
            if (isPayPerEvent && charging.calculateMaxEventChargeCountWithinLimit(START_EVENT) === 0) {
                return { eventChargeLimitReached: true, chargeableWithinLimit: {} };
            }
            return Actor.charge({ eventName: START_EVENT, count: 1, idempotencyKey: START_EVENT });
        },
        async pushJobs(jobs) {
            if (isPayPerEvent) {
                const before = charging.getChargedEventCount(JOB_EVENT);
                const result = await Actor.pushData(jobs, JOB_EVENT);
                return { ...result, pushedCount: charging.getChargedEventCount(JOB_EVENT) - before };
            }
            const result = await Actor.charge({ eventName: JOB_EVENT, count: jobs.length });
            await Actor.pushData(jobs);
            return { ...result, pushedCount: jobs.length };
        },
        saveSummary: (summary) => Actor.setValue('SUMMARY', summary),
    });
    for (const target of summary.targets) {
        if (target.status === 'failed') log.warning(`${target.target} — ${target.warning}`);
    }
    log.info(`Saved ${summary.jobsPushed} jobs from ${summary.targetsProcessed} targets (${summary.stopReason})`);
});

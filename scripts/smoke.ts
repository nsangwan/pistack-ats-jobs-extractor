import assert from 'node:assert/strict';
import { Ajv } from 'ajv';
import dataset from '../.actor/dataset_schema.json' with { type: 'json' };
import { discover } from '../src/discovery.js';
import { createHttp } from '../src/http.js';
import { providers } from '../src/providers/index.js';
import type { NormalizedJob } from '../src/types.js';

const targets = process.argv.slice(2);
if (!targets.length) targets.push('greenhouse:stripe', 'ashby:linear', 'greenhouse:airbnb');
const http = createHttp();
const ajv = new Ajv({ allErrors: true });
ajv.addFormat('date-time', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
ajv.addFormat('uri', /^https?:\/\/[^\s]+$/);
const validate = ajv.compile<NormalizedJob>(dataset.fields);
let successful = 0;
let sample: NormalizedJob | undefined;

for (const target of targets) {
    let count = 0;
    let board;
    try {
        board = await discover(target, http);
        for await (const job of providers[board.ats]({ board, http, maxJobs: 20, scrapedAt: new Date().toISOString() })) {
            assert.ok(validate(job), JSON.stringify(validate.errors));
            assert.ok(job.id.startsWith(`${board.ats}:${board.slug}:`));
            assert.ok(job.title.trim() && job.companyName.trim());
            assert.equal(job.isRemote, job.workplaceType === 'remote');
            sample ??= job;
            count++;
        }
    } catch (error) {
        if (error instanceof assert.AssertionError) throw error;
        console.warn(`${target} — ${error instanceof Error ? error.message : String(error)}`);
        continue;
    }
    if (count === 0) {
        console.warn(`${target} — no public jobs returned`);
        continue;
    }
    successful++;
    console.log(`${target} — ${count} normalized jobs verified`);
}

assert.ok(successful >= Math.min(2, targets.length), `Only ${successful}/${targets.length} boards returned jobs`);
assert.ok(sample);
const preview = sample.descriptionText;
console.log(JSON.stringify({
    ...sample,
    descriptionText: preview && preview.length > 240 ? `${preview.slice(0, 240)}…` : preview,
}, null, 2));

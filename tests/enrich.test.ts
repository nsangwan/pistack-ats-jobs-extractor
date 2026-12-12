import { describe, expect, it } from 'vitest';
import { classifySeniority, classifyWorkplace, htmlToText, normalizeEmploymentType, parseSalary } from '../src/enrich.js';

describe('salary parsing', () => {
    it.each([
        ['$110,000 – $150,000 per year', 110000, 150000, 'USD', 'year'],
        ['CAD $80–120k annually', 80000, 120000, 'CAD', 'year'],
        ['€80.000 bis €100.000 jährlich', 80000, 100000, 'EUR', 'year'],
        ['€2.500,50 – €3.000,75 per month', 2500.50, 3000.75, 'EUR', 'month'],
        ['£35.50–£41.25/hour', 35.50, 41.25, 'GBP', 'hour'],
        ['100 000 to 120 000 CHF yearly', 100000, 120000, 'CHF', 'year'],
        ['₹1.5M per annum', 1500000, 1500000, 'INR', 'year'],
        ['A$45/hr', 45, 45, 'AUD', 'hour'],
        ['Salary range is 95k to 120k USD', 95000, 120000, 'USD', 'unknown'],
    ])('parses %j', (text, salaryMin, salaryMax, salaryCurrency, salaryPeriod) => {
        expect(parseSalary(text)).toMatchObject({ salaryMin, salaryMax, salaryCurrency, salaryPeriod, salaryRaw: expect.any(String) });
    });

    it('prioritizes base pay over company financial figures and other amounts', () => {
        const intro = 'We plan to invest $1.9 billion in a new site in the coming years.';
        expect(parseSalary(intro, true).salaryRaw).toBeNull();
        expect(parseSalary(intro + '\nBase salary range for this position is $26.50-$32.00/ hr.', true))
            .toMatchObject({ salaryMin: 26.5, salaryMax: 32, salaryCurrency: 'USD', salaryPeriod: 'hour' });
    });

    it('skips experience ranges without currency and then finds compensation', () => {
        expect(parseSalary('3-5 years of experience.\nBase pay: $95k–$120k')).toMatchObject({
            salaryMin: 95000, salaryMax: 120000, salaryCurrency: 'USD',
        });
        expect(parseSalary('3-5 years of experience')).toEqual({
            salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: 'unknown', salaryRaw: null,
        });
    });
});

describe('workplace classification', () => {
    it.each([
        ['hybrid', 'Remote – US', 'This is an onsite role.', 'hybrid'],
        ['on_site', 'Seattle', null, 'onsite'],
        [null, 'Not remote', null, 'onsite'],
        [null, 'Anywhere', 'This is a fully remote position.', 'remote'],
        [null, 'Seattle', 'Debug remote servers.', 'unknown'],
        [null, 'Remote or on-site', null, 'hybrid'],
        [null, 'Dallas', 'Remote work is not offered.', 'onsite'],
    ])('classifies explicit %s, location %s, and description %s', (explicit, context, description, result) => {
        expect(classifyWorkplace(explicit, context, description)).toBe(result);
    });
});

it.each([
    ['Software Engineering Intern', 'intern'], ['Jr. QA Engineer', 'junior'], ['Engineer II', 'mid'],
    ['Engineer III', 'senior'], ['Sr. Engineer', 'senior'], ['Principal Engineer', 'staff'], ['Team Lead, Design', 'lead'],
    ['Senior Product Manager', 'manager'], ['Head of Design', 'director'], ['SVP of Sales', 'vp'],
    ['Chief Technology Officer', 'c_level'], ['Graphic Designer', 'unknown'],
])('classifies seniority for %s', (title, result) => {
    expect(classifySeniority(title)).toBe(result);
});

it.each([
    ['FullTime', 'Designer', 'full_time'], ['Part Time', 'Engineer', 'part_time'], ['Fixed-term contract', '', 'temporary'],
    ['Contract', '', 'contract'], ['', 'Data Intern', 'intern'], ['', 'Solutions Consultant', 'other'],
])('normalizes employment type %s with title %s', (type, title, result) => {
    expect(normalizeEmploymentType(type, title)).toBe(result);
});

describe('HTML cleanup', () => {
    it('decodes entities, keeps structure, and discards hidden or executable content', () => {
        expect(htmlToText('<h2>About &amp; role</h2><p>Build&nbsp;<strong>tools</strong>.<br>Join us.</p><ul><li>A &#x2713;</li><li>B</li></ul><script>alert(1)</script><style>body {}</style><noscript>Hidden</noscript><!-- Ignore -->'))
            .toBe('About & role\n\nBuild tools.\nJoin us.\n\n- A ✓\n\n- B');
    });
    it('handles encoded Greenhouse markup and empty descriptions', () => {
        expect(htmlToText('&lt;p&gt;Fast &amp;amp; simple.&lt;/p&gt;&lt;script&gt;skip()&lt;/script&gt;')).toBe('Fast & simple.');
        expect(htmlToText('  <p>&nbsp;</p>')).toBeNull();
        expect(htmlToText('Keep plain\ntext & punctuation.')).toBe('Keep plain\ntext & punctuation.');
    });
});

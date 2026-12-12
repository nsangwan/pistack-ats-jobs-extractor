import { vi } from 'vitest';
import type { Http } from '../src/http.js';

export const scrapedAt = '2026-07-10T12:00:00.000Z';

export const greenhouseJob = {
    id: 1001, title: 'Senior Platform Engineer', company_name: 'Example Labs',
    location: { name: 'New York, NY' }, departments: [{ name: 'Engineering' }],
    metadata: [{ name: 'Workplace Type', value: 'Hybrid' }, { name: 'Employment Type', value: 'Full-time' }],
    content: '&lt;p&gt;Build data systems.&lt;/p&gt;&lt;p&gt;Base salary: $155,000 to $190,000 per year.&lt;/p&gt;',
    first_published: '2026-07-05T08:00:00-04:00', updated_at: '2026-07-08T08:00:00-04:00',
    absolute_url: 'https://job-boards.greenhouse.io/example/jobs/1001',
};

export const leverJob = {
    id: 'af304fca-123e-454c-a696-d21a190805c7', text: 'Staff Engineer', workplaceType: 'remote',
    categories: { commitment: 'Contract', department: 'Engineering', team: 'Developer Tools', location: 'London', allLocations: ['London', 'Paris'] },
    descriptionPlain: 'Maintain CI pipelines.',
    lists: [{ text: 'Requirements', content: '<li>Git &amp; Linux</li>' }],
    salaryRange: { min: 60, max: 90, currency: 'GBP', interval: 'per-hour' },
    createdAt: 1783252800000, hostedUrl: 'https://jobs.lever.co/example/lever-id',
    applyUrl: 'https://jobs.lever.co/example/lever-id/apply',
};

export const ashbyJob = {
    title: 'Product Design Intern', department: 'Product', team: 'Design', workplaceType: 'Hybrid', isRemote: true,
    location: 'Berlin', secondaryLocations: [{ location: 'Amsterdam' }], employmentType: 'Intern',
    isListed: true, descriptionHtml: '<p>Design interfaces.</p>', publishedAt: '2026-07-06T10:15:00Z',
    jobUrl: 'https://jobs.ashbyhq.com/example/ashby-id', applyUrl: 'https://jobs.ashbyhq.com/example/ashby-id/application',
    compensation: {
        scrapeableCompensationSalarySummary: '€2,000 – €2,800 per month',
        summaryComponents: [{ compensationType: 'Equity' }, { compensationType: 'Salary', minValue: 2000, maxValue: 2800, interval: 'Monthly', currencyCode: 'EUR' }],
    },
};

export const smartJob = {
    id: '7440000012345', name: 'Product Analyst', company: { name: 'Example Labs' },
    location: { city: 'Austin', region: 'TX', country: 'US', remote: true, hybrid: false },
    department: {}, function: { label: 'Analytics' }, experienceLevel: { label: 'Entry Level' },
    typeOfEmployment: { id: 'permanent', label: 'Full-time' }, releasedDate: '2026-07-05T15:30:00Z',
    visibility: 'PUBLIC',
    postingUrl: 'https://jobs.smartrecruiters.com/example/7440000012345',
    applyUrl: 'https://jobs.smartrecruiters.com/example/7440000012345?oga=true',
    jobAd: { sections: { jobDescription: { text: '<p>Analyze adoption.</p>' }, qualifications: { text: '<ul><li>SQL</li></ul>' } } },
};

export const workableJob = {
    id: 984, shortcode: 'A123456B', title: 'Customer Support Manager', department: ['Revenue'], published: '2026-07-07',
    workplace: 'on_site', remote: false, type: 'full', state: 'published', isInternal: false,
    location: { city: 'Prague', region: 'Prague', country: 'Czechia' },
    locations: [{ city: 'Brno', country: 'Czechia' }, { city: 'London', hidden: true }],
    description: '<p>Manage support.</p>', requirements: '<p>Help desk experience</p>',
};

export const recruiteeJob = {
    id: 232, slug: 'staff-designer', title: 'Staff Designer', department: 'Design', employment_type_code: 'parttime_permanent',
    city: 'Amsterdam', country: 'NL', country_name: 'Netherlands', hybrid: true,
    locations: [{ city: 'Rotterdam', country_name: 'Netherlands' }], status: 'published',
    description: '<p>Design onboarding.</p>', published_at: '2026-07-08T13:00:00+02:00',
    careers_url: 'https://example.recruitee.com/o/staff-designer',
    careers_apply_url: 'https://example.recruitee.com/o/staff-designer/c/new',
};

export const bambooJob = {
    id: '35', jobOpeningName: 'Senior Support Engineer', departmentLabel: 'Infrastructure',
    employmentStatusLabel: 'Full-Time', locationType: '1', location: { city: 'Chicago', state: 'IL' },
    datePosted: '2026-07-05', description: '<p>Support customers.</p>', compensation: 'USD 120k – 140k annually',
    jobOpeningShareUrl: 'https://example.bamboohr.com/careers/35',
};

export function mockHttp(load: (url: string, init?: RequestInit) => unknown = () => { throw new Error('Unexpected JSON request'); }) {
    return {
        json: vi.fn(async (url: string, init?: RequestInit) => load(url, init)) as unknown as Http['json'],
        text: vi.fn<Http['text']>(async () => { throw new Error('Unexpected HTML request'); }),
    };
}

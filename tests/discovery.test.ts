import { expect, it } from 'vitest';
import { discover, parseTarget } from '../src/discovery.js';
import { HttpError } from '../src/http.js';
import { mockHttp } from './fixtures.js';

it.each([
    ['greenhouse:stripe', { ats: 'greenhouse', slug: 'stripe' }],
    ['https://boards.greenhouse.io/embed/job_board?for=example', { ats: 'greenhouse', slug: 'example' }],
    ['https://job-boards.eu.greenhouse.io/someone/jobs/123', { ats: 'greenhouse', slug: 'someone', region: 'eu' }],
    ['https://jobs.eu.lever.co/example', { ats: 'lever', slug: 'example', region: 'eu' }],
    ['https://jobs.ashbyhq.com/example/listing', { ats: 'ashby', slug: 'example' }],
    ['https://careers.smartrecruiters.com/ExampleLtd', { ats: 'smartrecruiters', slug: 'ExampleLtd' }],
    ['https://apply.workable.com/example/', { ats: 'workable', slug: 'example' }],
    ['https://example.recruitee.com/o/job', { ats: 'recruitee', slug: 'example' }],
    ['https://example.bamboohr.com/careers/5', { ats: 'bamboohr', slug: 'example' }],
])('parses %s as its provider board', (target, board) => {
    expect(parseTarget(target)).toEqual(board);
});

it('parses generic URLs and rejects invalid inputs', () => {
    expect(String(parseTarget('example.com'))).toBe('https://example.com/');
    expect(() => parseTarget('unknown:example')).toThrow('Unknown ATS');
    expect(() => parseTarget('ftp://example.com')).toThrow('public HTTP(S)');
});

it.each([
    ['<a href="https://jobs.lever.co/example">Careers</a>', 'lever'],
    ['<iframe data-src="//boards.greenhouse.io/embed/job_board?for=example&amp;x=1"></iframe>', 'greenhouse'],
    ['<script src="https://boards-api.greenhouse.io/v1/boards/example/jobs"></script>', 'greenhouse'],
    ['<script src="https://boards.greenhouse.io/embed/job_board/js?for=example"></script>', 'greenhouse'],
    ['<link rel="canonical" href="https://jobs.ashbyhq.com/example">', 'ashby'],
    ['<meta http-equiv="Refresh" content="0; URL=\'https://example.recruitee.com\'">', 'recruitee'],
])('discovers an ATS through %s', async (body, ats) => {
    const http = mockHttp();
    http.text.mockResolvedValue({ url: 'https://example.com/careers', body });
    expect(await discover('https://example.com/careers', http)).toEqual({ ats, slug: 'example' });
});

it('reads ATS URLs in serialized career page data without executing scripts', async () => {
    const http = mockHttp();
    const script = String.raw`<script>self.__next_f.push(["{\"jobUrl\":\"https:\/\/jobs.ashbyhq.com\/example\/abc\"}"])</script>`;
    http.text.mockResolvedValueOnce({ url: 'https://example.com/careers', body: script });
    expect(await discover('example.com/careers', http)).toEqual({ ats: 'ashby', slug: 'example' });
});

it('checks root, careers, then jobs after a redirect to the canonical domain', async () => {
    const http = mockHttp();
    http.text.mockResolvedValueOnce({ url: 'https://www.example.com/', body: '<h1>Home</h1>' })
        .mockRejectedValueOnce(new HttpError(404, new URL('https://www.example.com/careers')))
        .mockResolvedValueOnce({ url: 'https://jobs.ashbyhq.com/example', body: '' });
    expect(await discover('example.com', http)).toEqual({ ats: 'ashby', slug: 'example' });
    expect(http.text.mock.calls.map(([url]) => url)).toEqual([
        'https://example.com/', 'https://www.example.com/careers', 'https://www.example.com/jobs',
    ]);
});

it('detects a board from the redirect URL when its HTML returns an error', async () => {
    const http = mockHttp();
    http.text.mockRejectedValueOnce(new HttpError(403, new URL('https://jobs.lever.co/example')));
    expect(await discover('https://example.com/careers', http)).toEqual({ ats: 'lever', slug: 'example' });
});

it('explains unsupported sites without probing alternate paths for a non-root input', async () => {
    const http = mockHttp();
    http.text.mockResolvedValueOnce({
        url: 'https://example.com/work',
        body: '<a href="https://jobs.lever.co.example.net/example">Lookalike domain</a><script src="https://boards.greenhouse.io/embed/job_board/js"></script>',
    });
    await expect(discover('example.com/work', http)).rejects.toThrow('No supported ATS detected at https://example.com/work');
    expect(http.text).toHaveBeenCalledTimes(1);
});

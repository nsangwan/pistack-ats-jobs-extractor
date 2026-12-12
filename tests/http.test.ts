import { expect, it, vi } from 'vitest';
import { createHttp, publicHttpUrl } from '../src/http.js';

it('backs off on rate limits and server errors and sends a product user agent', async () => {
    const fetcher = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '2' } }))
        .mockResolvedValueOnce(new Response('', { status: 503 }))
        .mockResolvedValueOnce(new Response('{"ok":true}'));
    const pause = vi.fn().mockResolvedValue(undefined);
    expect(await createHttp(undefined, fetcher, pause).json('https://example.com')).toEqual({ ok: true });
    expect(pause.mock.calls.map(([ms]) => ms)).toEqual([2000, 1000]);
    const headers = new Headers(fetcher.mock.calls[0][1]?.headers);
    expect(headers.get('User-Agent')).toContain('PiStack-ATS-Jobs-Extractor');
    expect(headers.get('Accept')).toBe('application/json');
});

it('reports nonretryable errors without retrying and bounds retry attempts', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response('', { status: 404 }));
    const pause = vi.fn().mockResolvedValue(undefined);
    const http = createHttp(undefined, fetcher, pause);
    await expect(http.text('https://example.com')).rejects.toMatchObject({ status: 404 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(http.text('https://example.com')).rejects.toThrow('HTTP 404');
    fetcher.mockClear().mockImplementation(async () => new Response('', { status: 500 }));
    await expect(http.text('https://example.com')).rejects.toMatchObject({ status: 500 });
    expect(fetcher).toHaveBeenCalledTimes(3);
});

it('follows public redirects and returns the final URL', async () => {
    const fetcher = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(null, { status: 301, headers: { Location: '/jobs' } }))
        .mockResolvedValueOnce(new Response('Jobs'));
    expect(await createHttp(undefined, fetcher).text('https://example.com')).toEqual({ url: 'https://example.com/jobs', body: 'Jobs' });
});

it('rejects local addresses and revalidates redirect destinations', async () => {
    for (const value of ['http://127.1', 'http://[::ffff:7f00:1]', 'http://169.254.169.254/', 'http://internal.local/', 'http://user:secret@example.com/']) {
        expect(() => publicHttpUrl(value)).toThrow('public HTTP(S)');
    }
    const fetcher = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1' } }));
    await expect(createHttp(undefined, fetcher).text('https://example.com')).rejects.toThrow('public HTTP(S)');
    expect(fetcher).toHaveBeenCalledTimes(1);
});

it('does not issue new requests when cancelled', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const controller = new AbortController();
    controller.abort();
    await expect(createHttp(controller.signal, fetcher).text('https://example.com')).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).not.toHaveBeenCalled();
});

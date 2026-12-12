import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import ipaddr from 'ipaddr.js';
import { Agent } from 'undici';

const USER_AGENT = 'PiStack-ATS-Jobs-Extractor/1.0 (public job boards)';
const MAX_BYTES = 24 * 1024 * 1024;

export class HttpError extends Error {
    constructor(public readonly status: number, public readonly url: URL) {
        super(`HTTP ${status} from ${url.origin}${url.pathname}`);
    }
}

function isPublicIp(address: string): boolean {
    return ipaddr.process(address).range() === 'unicast';
}

export function publicHttpUrl(value: string, base?: string | URL): URL {
    const url = new URL(value, base);
    const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
    const isLiteral = isIP(host);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port
        || (isLiteral ? !isPublicIp(host) : (!host.includes('.') || /\.(?:localhost|local|internal|test|invalid)$/.test(host)))) {
        throw new Error('Expected a public HTTP(S) URL');
    }
    return url;
}

// Validate the addresses returned to the connection itself, including each redirect host.
const dispatcher = new Agent({
    connect: {
        lookup(host, options, callback) {
            lookup(host, { ...options, all: true }, (error, addresses) => {
                const publicAddresses = addresses?.filter(({ address }) => isPublicIp(address)) ?? [];
                const first = publicAddresses[0];
                if (error || !first) {
                    callback(error ?? new Error('Host has no public addresses'), '', 0);
                } else if (options.all) {
                    callback(null, publicAddresses);
                } else {
                    callback(null, first.address, first.family);
                }
            });
        },
    },
});

export interface Http {
    text(url: string, init?: RequestInit): Promise<{ body: string; url: string }>;
    json<T>(url: string, init?: RequestInit): Promise<T>;
}

async function readBody(response: Response): Promise<string> {
    if (!response.body) return '';
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let body = '';
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) return body + decoder.decode();
            size += value.byteLength;
            if (size > MAX_BYTES) {
                await reader.cancel();
                throw new Error('HTTP response exceeds the size limit');
            }
            body += decoder.decode(value, { stream: true });
        }
    } finally {
        reader.releaseLock();
    }
}

export function createHttp(signal?: AbortSignal, fetcher = fetch, pause = delay): Http {
    async function text(input: string, init?: RequestInit): Promise<{ body: string; url: string }> {
        const signals = [signal, init?.signal].filter((value): value is AbortSignal => Boolean(value));
        const cancellation = AbortSignal.any(signals);
        const headers = new Headers(init?.headers);
        headers.set('User-Agent', USER_AGENT);
        for (let attempt = 0; ; attempt++) {
            cancellation.throwIfAborted();
            const requestSignal = AbortSignal.any([cancellation, AbortSignal.timeout(15_000)]);
            let url = publicHttpUrl(input);
            let method = init?.method ?? 'GET';
            let body = init?.body;
            let response: Response;
            for (let redirects = 0; ; redirects++) {
                const options = { ...init, method, body, headers, dispatcher, redirect: 'manual' as const, signal: requestSignal };
                response = await fetcher(url, options);
                const location = response.headers.get('location');
                if (![301, 302, 303, 307, 308].includes(response.status) || !location) break;
                await response.body?.cancel();
                if (redirects === 5) throw new Error('Too many HTTP redirects');
                const next = publicHttpUrl(location, url);
                if (method !== 'GET' && next.origin !== url.origin) throw new Error('Unexpected cross-origin redirect for an API request');
                if (response.status === 303 || ([301, 302].includes(response.status) && method === 'POST')) {
                    method = 'GET';
                    body = undefined;
                }
                url = next;
            }
            if (response.ok) return { body: await readBody(response), url: url.href };
            await response.body?.cancel();
            if (attempt === 2 || (response.status !== 429 && response.status < 500)) {
                throw new HttpError(response.status, url);
            }
            const retryAfter = response.headers.get('retry-after');
            const requested = retryAfter === null ? 0 : /^\d+$/.test(retryAfter)
                ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
            if (requested > 30_000) throw new HttpError(response.status, url);
            await pause(Math.max(500 * 2 ** attempt, requested || 0), undefined, { signal: cancellation });
        }
    }
    return {
        text,
        async json<T>(url: string, init?: RequestInit): Promise<T> {
            const headers = new Headers(init?.headers);
            headers.set('Accept', 'application/json');
            return JSON.parse((await text(url, { ...init, headers })).body) as T;
        },
    };
}

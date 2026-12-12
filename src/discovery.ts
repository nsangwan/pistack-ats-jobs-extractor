import { parse } from 'parse5';
import type { DefaultTreeAdapterTypes } from 'parse5';
import { HttpError, publicHttpUrl } from './http.js';
import type { Http } from './http.js';
import { ATS } from './types.js';
import type { Ats, Board } from './types.js';

const SLUG = /^[a-z0-9][a-z0-9_-]*$/i;
const GH_EMBED = /^\/(?:embed\/)?(?:job_board|job_app)(?:\/js)?$/;

export function boardFromUrl(url: URL): Board | null {
    const host = url.hostname.replace(/\.$/, '');
    const parts = url.pathname.split('/').filter(Boolean);
    let ats: Ats;
    let slug = parts[0];
    let region: Board['region'];
    if (/^(?:boards|job-boards|boards-api)(?:\.eu)?\.greenhouse\.io$/.test(host)) {
        ats = 'greenhouse';
        region = host.includes('.eu.') ? 'eu' : undefined;
        if (GH_EMBED.test(url.pathname.replace(/\/$/, ''))) slug = url.searchParams.get('for') ?? '';
        else if (host.startsWith('boards-api')) slug = parts[0] === 'v1' && parts[1] === 'boards' ? parts[2] : '';
        else if (['embed', 'jobs', 'job_board', 'job_app'].includes(slug)) return null;
    } else if (/^(?:jobs|api)(?:\.eu)?\.lever\.co$/.test(host)) {
        ats = 'lever';
        region = host.includes('.eu.') ? 'eu' : undefined;
        if (host.startsWith('api')) slug = parts[0] === 'v0' && parts[1] === 'postings' ? parts[2] : '';
    } else if (host === 'jobs.ashbyhq.com' || host === 'api.ashbyhq.com') {
        ats = 'ashby';
        if (host.startsWith('api')) slug = parts[0] === 'posting-api' && parts[1] === 'job-board' ? parts[2] : '';
    } else if (['careers.smartrecruiters.com', 'jobs.smartrecruiters.com', 'api.smartrecruiters.com'].includes(host)) {
        ats = 'smartrecruiters';
        if (host.startsWith('api')) slug = parts[0] === 'v1' && parts[1] === 'companies' ? parts[2] : '';
    } else if (host === 'apply.workable.com') {
        ats = 'workable';
        if (slug === 'api') slug = parts[1] === 'v3' && parts[2] === 'accounts' ? parts[3] : '';
        if (slug === 'j') return null;
    } else if (/^[^.]+\.recruitee\.com$/.test(host) && !['www', 'api', 'docs'].includes(host.split('.')[0])) {
        ats = 'recruitee';
        slug = host.split('.')[0];
    } else if (/^[^.]+\.bamboohr\.com$/.test(host) && ['careers', 'jobs'].includes(slug)) {
        ats = 'bamboohr';
        slug = host.split('.')[0];
    } else return null;
    if (!slug || !SLUG.test(slug)) return null;
    return region ? { ats, slug, region } : { ats, slug };
}

export function parseTarget(target: string): Board | URL {
    const shorthand = /^([a-z]+):([a-z0-9_-]+)$/i.exec(target.trim());
    if (shorthand) {
        const ats = shorthand[1].toLowerCase() as Ats;
        if (!(ATS as readonly string[]).includes(ats) || !SLUG.test(shorthand[2])) {
            throw new Error('Unknown ATS or invalid board slug');
        }
        return { ats, slug: shorthand[2] };
    }
    const value = target.trim();
    const url = publicHttpUrl(/^[\w+.-]+:\/\//.test(value) ? value : `https://${value}`);
    return boardFromUrl(url) ?? url;
}

function scanHtml(html: string, page: URL): Board | null {
    const candidates: string[][] = [[], [], []];
    const inlineScripts: string[] = [];
    let base = page;
    for (const element of elements(parse(html))) {
        const { tagName, attrs } = element;
        const attr = (name: string) => attrs.find((item) => item.name === name)?.value;
        const href = attr('href');
        const src = attr('src') ?? attr('data-src');
        if (tagName === 'base' && href && base === page) {
            try { base = publicHttpUrl(href, page); } catch { /* Ignore invalid bases. */ }
        }
        if (tagName === 'link' && attr('rel')?.toLowerCase().split(/\s+/).includes('canonical') && href) candidates[0].push(href);
        if ((tagName === 'script' || tagName === 'iframe') && src) candidates[1].push(src);
        if (tagName === 'script' && !src) {
            for (const node of element.childNodes) {
                if ('value' in node) inlineScripts.push(node.value);
            }
        }
        if (tagName === 'a' && href) candidates[2].push(href);
        if (tagName === 'meta' && attr('http-equiv')?.toLowerCase() === 'refresh') {
            const redirect = attr('content')?.match(/;\s*url\s*=\s*['"]?(.*?)['"]?$/i)?.[1];
            if (redirect) candidates[0].push(redirect);
        }
    }
    for (const hint of boardHints(candidates, inlineScripts)) {
        try {
            const board = boardFromUrl(publicHttpUrl(hint, base));
            if (board) return board;
        } catch { /* Ignore non-HTTP links and invalid URLs. */ }
    }
    return null;
}

function* boardHints(candidates: string[][], inlineScripts: string[]): Generator<string> {
    for (const group of candidates) yield* group;
    // Some career pages embed ATS links in their initial serialized page data.
    for (const script of inlineScripts) {
        const decoded = script.replace(/\\\//g, '/').replace(/\\u0026/g, '&');
        for (const match of decoded.matchAll(/(?:https?:)?\/\/[a-z0-9.-]+(?:\/[^\s"'\\<>()]*)?/gi)) yield match[0];
    }
}

function* elements(root: DefaultTreeAdapterTypes.Node): Generator<DefaultTreeAdapterTypes.Element> {
    const nodes = [root];
    while (nodes.length) {
        const node = nodes.pop()!;
        if ('tagName' in node) yield node;
        if ('childNodes' in node) {
            for (let i = node.childNodes.length - 1; i >= 0; i--) nodes.push(node.childNodes[i]);
        }
    }
}

export async function discover(target: string, http: Http): Promise<Board> {
    const parsed = parseTarget(target);
    if (!(parsed instanceof URL)) return parsed;
    const paths = parsed.pathname === '/' ? ['', '/careers', '/jobs'] : [''];
    const failures: string[] = [];
    let origin = parsed.origin;
    for (const path of paths) {
        try {
            const response = await http.text(path ? new URL(path, origin).href : parsed.href);
            const finalUrl = publicHttpUrl(response.url);
            origin = finalUrl.origin;
            const board = boardFromUrl(finalUrl) ?? scanHtml(response.body, finalUrl);
            if (board) return board;
        } catch (error) {
            const board = error instanceof HttpError ? boardFromUrl(error.url) : null;
            if (board) return board;
            failures.push(error instanceof Error ? error.message : String(error));
        }
    }
    const detail = failures.length ? ` (${failures.join('; ')})` : '';
    throw new Error(`No supported ATS detected at ${parsed.origin}${parsed.pathname}${detail}`);
}

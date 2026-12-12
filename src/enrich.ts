import { parseFragment } from 'parse5';
import type { DefaultTreeAdapterTypes } from 'parse5';
import type { EmploymentType, Salary, Seniority, Workplace } from './types.js';

const HIDDEN = new Set(['script', 'style', 'noscript', 'template', 'head', 'svg']);
const BLOCK = /^(?:p|div|section|article|h[1-6]|blockquote|ul|ol|table|tr|header|footer|pre|hr)$/;
const NEWLINE = Symbol('newline');

export function htmlToText(value: string | null | undefined): string | null {
    if (!value?.trim()) return null;
    // Greenhouse can HTML-escape the entire markup string.
    let html = value;
    for (let i = 0; i < 2 && !/<[a-z]/i.test(html) && /&(?:amp;)?(?:lt;|#0*60;|#x0*3c;)/i.test(html); i++) {
        html = parseFragment(html).childNodes.map((node) => 'value' in node ? node.value : '').join('');
    }
    const output: string[] = [];
    const nodes: (DefaultTreeAdapterTypes.Node | typeof NEWLINE)[] = [...parseFragment(html).childNodes].reverse();
    while (nodes.length) {
        const node = nodes.pop()!;
        if (node === NEWLINE) {
            output.push('\n');
        } else if ('value' in node) {
            output.push(node.value.replace(/[\t\f\v\u00a0 ]+/g, ' '));
        } else if ('tagName' in node && !HIDDEN.has(node.tagName)) {
            const block = BLOCK.test(node.tagName);
            if (block || node.tagName === 'br') output.push('\n');
            if (node.tagName === 'li') output.push('\n- ');
            if (/^t[dh]$/.test(node.tagName)) output.push(' ');
            if (block || node.tagName === 'li') nodes.push(NEWLINE);
            for (let i = node.childNodes.length - 1; i >= 0; i--) nodes.push(node.childNodes[i]);
        }
    }
    return output.join('').replace(/ +/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim() || null;
}

export function classifyWorkplace(explicit: string | null, context: string, description: string | null): Workplace {
    const classify = (text: string): Workplace => {
        if (/\bhybrid\b|\bremote\s*(?:\/|or)\s*on[ -]?site\b/i.test(text)) return 'hybrid';
        if (/\b(?:on[ -]?site|in[ -]office|in[ -]person|office[ -]based|no remote|not (?:a )?remote|remote (?:work )?(?:is )?not (?:available|offered|permitted))\b/i.test(text)) return 'onsite';
        if (/\bremote\b|\bwork from (?:anywhere|home)\b|\bwfh\b|\bfully distributed\b/i.test(text)) return 'remote';
        return 'unknown';
    };
    const declared = classify((explicit ?? '').replace(/_/g, ' '));
    if (declared !== 'unknown') return declared;
    const inferred = classify(context);
    if (inferred !== 'unknown') return inferred;
    return classify(description?.split(/\n|(?<=[.!?])\s/).filter((line) =>
        /\b(?:hybrid|on[ -]?site|in[ -]office|work from (?:anywhere|home)|fully remote|remote[- ]first|remote (?:role|position|work|only)|(?:role|position) is remote|no remote|not (?:a )?remote)\b/i.test(line),
    ).join('\n') ?? '');
}

export function classifySeniority(title: string): Seniority {
    const patterns: [Seniority, RegExp][] = [
        ['c_level', /\bchief\b.*\bofficer\b|\b(?:ceo|cto|cfo|coo|cmo|cio|cpo|ciso|chro|cro)\b/i],
        ['vp', /\b(?:vice president|s?v\.?p\.?|evp)\b/i],
        ['director', /\b(?:director|head of)\b/i],
        ['intern', /\b(?:intern(?:ship)?|co[- ]?op|apprentice)\b/i],
        ['manager', /\b(?:manager|supervisor)\b/i],
        ['staff', /\b(?:staff|principal|distinguished|fellow)\b/i],
        ['lead', /\b(?:lead|team lead)\b/i],
        ['senior', /\b(?:senior|sr|iii|iv)\b/i],
        ['junior', /\b(?:junior|jr|entry[- ]level|new grad(?:uate)?|graduate trainee)\b/i],
        ['mid', /\b(?:mid(?:[- ]level)?|intermediate|ii)\b/i],
        ['junior', /\b(?:associate|level i)\b/i],
    ];
    return patterns.find(([, pattern]) => pattern.test(title))?.[0] ?? 'unknown';
}

export function normalizeEmploymentType(value: string, title: string): EmploymentType {
    const classify = (text: string): EmploymentType => {
        if (/\bintern(?:ship)?\b|\bco[ -]?op\b/i.test(text)) return 'intern';
        if (/\b(?:fixed[ -]term|temporary|temp|seasonal)\b/i.test(text)) return 'temporary';
        if (/\b(?:contract(?:or)?|freelance|consultant)\b/i.test(text)) return 'contract';
        if (/\bpart[ -]?time\b/i.test(text)) return 'part_time';
        if (/\bfull[ -]?time\b|^permanent$/i.test(text)) return 'full_time';
        return 'other';
    };
    const declared = classify(value.replace(/_/g, ' '));
    if (declared !== 'other') return declared;
    return classify(title.replace(/\b(?:consultant|contract manager)\b/gi, ''));
}

export function salaryPeriod(value: string | null | undefined): Salary['salaryPeriod'] {
    if (/\b(?:hour(?:ly|s)?|hr|perhour)\b/i.test(value ?? '')) return 'hour';
    if (/\b(?:month(?:ly|s)?|mo|permonth)\b/i.test(value ?? '')) return 'month';
    if (/\b(?:year(?:ly|s)?|annual(?:ly)?|annum|jährlich|yr|peryear|p\.a\.)/i.test(value ?? '')) return 'year';
    return 'unknown';
}

const UNITS = 'USD|EUR|GBP|CAD|AUD|INR|CHF|JPY|NZD|SGD|HKD|SEK|NOK|DKK|PLN|BRL|MXN|ZAR|AED|ILS|CNY|KRW|PHP|TWD|THB|IDR|VND|COP|CLP|CZK|HUF|RON|TRY|SAR|KWD|MYR|PKR|BDT|ARS|PEN|UAH';
const CURRENCY = `(?:US\\$|CA?\\$|AU?\\$|NZ\\$|HK\\$|S\\$|[€£₹¥$]|\\b(?:${UNITS})\\b(?:\\s*\\$)?)`;
const AMOUNT = '(?:\\d{1,3}(?:[ ,.]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?\\s*(?:[kKmM](?![a-zA-Z]))?';
const RANGE = new RegExp(`(${CURRENCY})?\\s*(${AMOUNT})\\s*(${CURRENCY})?\\s*(?:[-–—]|\\b(?:to|bis)\\b)\\s*(${CURRENCY})?\\s*(${AMOUNT})\\s*(${CURRENCY})?`, 'gi');
const SINGLE = new RegExp(`(?:(${CURRENCY})\\s*(${AMOUNT})|(${AMOUNT})\\s*(${CURRENCY}))`, 'gi');

export function parseSalary(text: string | null | undefined, fromDescription = false): Salary {
    const empty: Salary = { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: 'unknown', salaryRaw: null };
    if (!text) return empty;
    let best = empty;
    let bestScore = -1;
    for (const line of text.split(/\n+/)) {
        const ranges = [...line.matchAll(RANGE)].map((match) => ({
            match, low: match[2], high: match[5], units: [match[1], match[3], match[4], match[6]],
        }));
        const singles = [...line.matchAll(SINGLE)].map((match) => ({
            match, low: match[2] ?? match[3], high: undefined, units: [match[1], match[4]],
        }));
        for (const { match, low, high, units } of [...ranges, ...singles]) {
            const unit = units.find((value) => value && value !== '$') ?? units.find(Boolean);
            if (!unit || !low) continue;
            const symbols: Record<string, string> = {
                '$': 'USD', 'US$': 'USD', 'C$': 'CAD', 'CA$': 'CAD', 'A$': 'AUD', 'AU$': 'AUD', 'NZ$': 'NZD',
                'HK$': 'HKD', 'S$': 'SGD', '€': 'EUR', '£': 'GBP', '₹': 'INR', '¥': 'JPY',
            };
            const currencyCode = (value: string) => {
                const currency = value.toUpperCase();
                return symbols[currency] ?? currency.replace(/\s*\$$/, '');
            };
            const currency = currencyCode(unit);
            if (units.some((value) => value && value !== '$' && currencyCode(value) !== currency)) continue;
            const suffix = (value: string) => value.trim().match(/[km]$/i)?.[0].toLowerCase();
            const amount = (value: string, fallback?: string) => {
                const multiplier = suffix(value) ?? (parseFloat(value) < 1000 ? fallback : undefined);
                const number = value.trim().replace(/[km]$/i, '').replace(/\s/g, '')
                    .replace(/[.,](?=\d{3}(?:[.,]|$))/g, '').replace(',', '.');
                return Number(number) * (multiplier === 'k' ? 1000 : multiplier === 'm' ? 1_000_000 : 1);
            };
            const a = amount(low, high ? suffix(high) : undefined);
            const b = high ? amount(high, suffix(low)) : a;
            if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
            const index = match.index ?? 0;
            const before = line.slice(Math.max(0, index - 100), index);
            const after = line.slice(index + match[0].length);
            const periodText = after.match(/^\s*(?:(?:\/|per\s+|a\s+|an\s+)\s*)?(?:hour(?:ly)?\b|hr\b|month(?:ly)?\b|mo\b|year(?:ly)?\b|yr\b|annual(?:ly)?\b|annum\b|jährlich\b|p\.a\.)/i)?.[0] ?? '';
            const payContext = /\b(?:base pay|base salary|pay range|salary|hourly pay|annual pay|compensation|wages?)\b/i;
            const payCue = payContext.test(before) || /^\s*(?:in\s+)?(?:base pay|base salary|salary|compensation)\b/i.test(after);
            if (fromDescription && !payCue && !periodText && !high) continue;
            if (fromDescription && /^\s*(?:billion|million|in revenue|in funding|in sales|budget|sign[- ]on|referral|stipend)\b/i.test(after)) continue;
            const score = Number(Boolean(high)) + 2 * Number(Boolean(periodText)) + 4 * Number(payCue);
            if (score <= bestScore) continue;
            bestScore = score;
            const period = salaryPeriod(periodText || (payCue ? before : ''));
            best = {
                salaryMin: Math.min(a, b),
                salaryMax: Math.max(a, b),
                salaryCurrency: currency,
                salaryPeriod: period,
                salaryRaw: (match[0] + periodText).trim(),
            };
        }
    }
    return best;
}

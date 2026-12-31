// Display regexes turn a piece of a reply into a panel. The words such a regex looks for have to survive the translation,
// or the panel is not drawn. Which ones those are is found by trying: a word is swapped, and the regex runs again.

import { ctx } from './store.js';
import { sealedRanges } from './seal.js';

let engine = null;
/** SillyTavern's own list also knows which regexes of a character or preset are allowed. */
export async function loadRegexes(path = '/scripts/extensions/regex/engine.js') {
    try {
        engine = await import(path);
    } catch { /* The regexes for all characters are still read from the settings. */ }
}

const PAGE = /```|<(?:!doctype|html|head|body|div|section|article|table|details|ul|ol|style|script|iframe|svg)\b/i;
const TAG = /<[a-z]/i;

function parse({ findRegex, substituteRegex }) {
    try {
        const text = Number(substituteRegex) ? ctx().substituteParams(findRegex) : findRegex;
        const [, , body, flags] = text.match(/(\/?)([\s\S]+)\1([a-z]*)/i);
        return new RegExp(body, `${flags.replace(/[dgy]/g, '')}dy`);
    } catch {
        return null;
    }
}

/** The regexes that change how a message looks. @returns {{find: RegExp, put: string}[]} */
export function panelsFor(message) {
    const { extensionSettings } = ctx();
    if (extensionSettings.disabledExtensions?.includes('regex')) return [];
    let list;
    try {
        list = engine?.getRegexScripts({ allowedOnly: true });
    } catch { /* Read below. */ }
    return (list ?? (Array.isArray(extensionSettings.regex) ? extensionSettings.regex : []))
        .filter(item => item?.findRegex && !item.disabled && item.markdownOnly && item.placement?.includes(message.is_user ? 1 : 2) && TAG.test(item.replaceString ?? ''))
        .map(item => ({ find: parse(item), put: item.replaceString })).filter(item => item.find);
}

/** A stand-in for the translated word: letters the language it goes into is written with. */
const OTHER = { ko: '가나', ja: 'かな', zh: '中文', ru: 'да', th: 'กข' };
const alike = word => word.replace(/\p{Lu}/gu, 'Q').replace(/[^Q]/gu, 'q');

/** Whether the regex still takes the same piece, group by group, with another word at from..to. */
function survives(find, text, match, from, to, word) {
    find.lastIndex = match.index;
    const now = find.exec(text.slice(0, from) + word + text.slice(to));
    const moved = at => at <= from ? at : at >= to ? at + word.length - (to - from) : NaN;
    return Boolean(now) && match.indices.every((pair, index) => pair ? now.indices[index]?.[0] === moved(pair[0]) && now.indices[index][1] === moved(pair[1]) : !now.indices[index]);
}

function* matches(find, text) {
    const all = new RegExp(find.source, find.flags.replace('y', 'g'));
    for (const match of text.matchAll(all)) if (match[0]) yield match;
}

/** Names in front of a colon that the script of the panel itself looks for. */
function labels(match, put) {
    if (!/<script/i.test(put)) return [];
    return [...match[0].matchAll(/(?<=^|[\n|;,[{>])[ \t"']*(\p{L}[\p{L}\p{N} _-]{0,30}?)["']?[ \t]*[:=]/gdu)].filter(([, name]) => put.includes(name))
        .map(({ indices }) => indices[1].map(at => at + match.index));
}

/** Longest value that is left as it is because the regex only takes certain letters. Longer ones are prose, and prose is translated. */
const SHORT = 40;
/** Milliseconds after which the search ends, for texts and regexes of an unusual size. */
const PATIENCE = 400;

/** @returns {[number, number][]} the pieces of the text that must not be translated, in order and apart from each other */
export function keptRanges(text, panels, target, skipTags = []) {
    if (!panels.length) return [];
    const sealed = sealedRanges(text, skipTags);
    const free = (from, to) => !sealed.some(([start, end]) => from < end && to > start);
    const found = [];
    const end = Date.now() + PATIENCE;
    for (const { find, put } of panels) {
        const page = PAGE.test(put);
        const whole = /\{\{match\}\}|\$0/i.test(put);
        for (const match of matches(find, text)) {
            if (page) found.push(...labels(match, put).filter(range => free(...range)));
            for (const { 0: word, index } of match[0].matchAll(/\p{L}[\p{L}\p{M}'’]*/gu)) {
                if (Date.now() > end) break;
                const [from, to] = [match.index + index, match.index + index + word.length];
                if (!free(from, to) || /[\p{L}\p{M}]/u.test((text[from - 1] ?? '') + (text[to] ?? ''))) continue;
                const group = match.indices.slice(1).filter(pair => pair && pair[0] <= from && pair[1] >= to).sort((a, b) => (a[1] - a[0]) - (b[1] - b[0]))[0];
                // A regex that only colours a word shows that word, so it is translated.
                if (!page && (group || whole)) continue;
                const literal = !survives(find, text, match, from, to, alike(word));
                const [start, stop] = group ?? match.indices[0];
                if (!literal && (stop - start > SHORT || survives(find, text, match, from, to, OTHER[target] ?? 'zq'))) continue;
                // The sign behind it belongs to it, and so does a space the regex insists on.
                const sign = text.slice(to).match(/^[:=|\]：]+/)?.[0].length ?? 0;
                const space = text.slice(to + sign).match(/^[ \t]+/)?.[0].length ?? 0;
                const needed = space && !survives(find, text, match, to + sign, to + sign + space, '');
                found.push([from, to + (free(to, to + sign + space) ? sign + (needed ? space : 0) : 0)]);
            }
        }
    }
    const list = [];
    for (const [from, to] of found.sort((a, b) => a[0] - b[0])) {
        const last = list.at(-1);
        // "Current Location:" is one piece.
        if (last && (from <= last[1] || (/^[ \t_-]+$/.test(text.slice(last[1], from)) && free(last[1], from)))) last[1] = Math.max(last[1], to);
        else list.push([from, to]);
    }
    return list;
}

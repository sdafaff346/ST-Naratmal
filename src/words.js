// The word book: fixed translations for places, groups, skills and things, with a short explanation.

import { parseJson, text } from './cards.js';
import { stripMarkers } from './footnotes.js';

export const WORD_FIELDS = ['source', 'target', 'kind', 'note'];
/** slang: understood as noted, but worded to fit the sentence. All other kinds keep one fixed wording. */
const KINDS = ['place', 'group', 'skill', 'item', 'slang'];

let counter = 0;
export function newWord(values = {}) {
    const word = { id: `w${Date.now().toString(36)}${(counter++).toString(36)}`, enabled: values.enabled !== false };
    for (const field of WORD_FIELDS) word[field] = text(values[field]);
    if (!KINDS.includes(word.kind)) word.kind = '';
    return word;
}

/** One entry may list several spellings: "Night Oven, the Oven". */
export const spellings = value => String(value ?? '').split(/,(?!\d{3}(?!\d))|[\n、，]/).map(item => item.trim()).filter(Boolean);

export function sameWord(a, b) {
    const known = new Set(spellings(a.source).map(item => item.toLowerCase()));
    return spellings(b.source).some(item => known.has(item.toLowerCase()));
}

const usable = word => word.enabled && spellings(word.source).length && spellings(word.target).length;

/** Chat words replace character words with the same spelling. */
export function mergeWords(characterWords, chatWords) {
    const chat = chatWords.filter(usable);
    return [...chat, ...characterWords.filter(word => usable(word) && !chat.some(other => sameWord(word, other)))];
}

/** @param {boolean} loose slang is used as a verb, too: slay, slayed, slayin' */
function pattern(name, loose = false) {
    const escaped = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (loose && /[a-z]{3}$/i.test(name)) {
        const last = escaped.at(-1);
        const forms = last === 'e' ? `${escaped.slice(0, -1)}(?:e[sd]?|ing|in'?)` : /[^aeiou]y$/.test(escaped) ? `${escaped.slice(0, -1)}(?:y|ies|ied|ying|yin')` : `${escaped}(?:e?s|${/[aeiouwxy]/.test(last) ? '' : `${last}?`}(?:ed|ing|in'?))?`;
        return new RegExp(`(?<![\\p{Script=Latin}\\d])${forms}(?![\\p{Script=Latin}\\d])`, 'gu');
    }
    // 킹받다 also stands for 킹받네, 킹받아.
    if (loose && /^[가-힣 ]{2,}다$/.test(name)) return new RegExp(`(?<![가-힣])${escaped.slice(0, -1)}`, 'gu');
    // Latin words need borders (a plural is fine); Korean takes particles after the word, so only the front is checked.
    if (/^[\x00-\u024f]+$/.test(name)) return new RegExp(`(?<![\\p{Script=Latin}\\d])${/[^aeiou]y$/.test(escaped) ? `${escaped.slice(0, -1)}(?:y|ies)` : `${escaped}(?:e?s)?`}(?![\\p{Script=Latin}\\d])`, 'gu');
    return new RegExp(/^[가-힣]/.test(name) ? `(?<![가-힣])${escaped}` : escaped, 'gu');
}

/**
 * Only the words found in the text are used. Longer names go first, so "Oven" is not found inside "Night Oven".
 * @param {boolean} reverse true for the user's own message, which goes from the translated name back to the original one
 */
export function matchWords(source, words, reverse = false, limit = 60) {
    let rest = source.toLowerCase().replace(/’/g, '\'');
    const [from, to] = reverse ? ['target', 'source'] : ['source', 'target'];
    const hits = new Map();
    const names = words.flatMap(word => spellings(word[from]).map(name => ({ word, name }))).sort((a, b) => b.name.length - a.name.length);
    for (const { word, name } of names) {
        const next = rest.replace(pattern(name.replace(/’/g, '\''), word.kind === 'slang'), '\n');
        if (next !== rest) hits.set(word, [...hits.get(word) ?? [], name]);
        rest = next;
    }
    return words.filter(word => hits.has(word)).slice(0, limit)
        .map(word => ({ names: hits.get(word), meaning: spellings(word[to])[0], accepted: spellings(word[to]), kind: word.kind, note: word.note }));
}

const squeeze = text => text.toLowerCase().replace(/’/g, '\'').replace(/\s+/g, '');

/** Matched words whose fixed translation does not appear in the result. Spacing is not held against it, and slang has no fixed one. */
export function missedWords(translation, matched) {
    const text = squeeze(stripMarkers(translation));
    const plain = translation.toLowerCase().replace(/’/g, '\'');
    return matched.filter(word => word.kind !== 'slang' && !word.accepted.some(name => text.includes(squeeze(name)) || pattern(name.replace(/’/g, '\'')).test(plain))).map(word => `${word.names[0]} → ${word.meaning}`);
}

export function describeWord({ names, meaning, accepted, kind, note }) {
    const slang = kind === 'slang';
    return [`${names.join(', ')} = ${slang ? accepted.join(' / ') : meaning}`, slang ? '' : kind, note.replace(/\s*\n+\s*/g, ' / ')].filter(Boolean).join(' | ');
}

/** Lines like "Night Oven = 밤의 화덕 | a bakery", pasted from anywhere. bad: how many lines were not understood. */
export function parseLines(value, kind = '') {
    const words = [];
    let bad = 0;
    for (const line of String(value ?? '').split('\n').map(item => item.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean)) {
        const [, source = '', rest = ''] = line.match(/^(.+?)\s*(?:=>|->|→|=|\t)\s*(.+)$/) ?? [];
        const [target, ...note] = rest.split('|');
        const word = newWord({ source, target, kind, note: note.join('|') });
        if (usable(word)) words.push(word);
        else bad++;
    }
    return { words, bad };
}

/** Reads the model's draft and leaves out anything already in the book. */
export function parseWords(reply, known) {
    const { words } = parseJson(reply);
    const kept = [];
    for (const item of Array.isArray(words) ? words : []) {
        if (!item || typeof item !== 'object') continue;
        const word = newWord({ ...item, enabled: true });
        if (usable(word) && ![...known, ...kept].some(old => sameWord(old, word))) kept.push(word);
    }
    return kept;
}

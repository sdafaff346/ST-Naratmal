// The word book: fixed translations for places, groups, skills and things, with a short explanation.

import { parseJson, text } from './cards.js';
import { stripMarkers } from './footnotes.js';

export const WORD_FIELDS = ['source', 'target', 'kind', 'note'];
const KINDS = ['place', 'group', 'skill', 'item'];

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

function pattern(name) {
    const escaped = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
        const next = rest.replace(pattern(name.replace(/’/g, '\'')), '\n');
        if (next !== rest) hits.set(word, [...hits.get(word) ?? [], name]);
        rest = next;
    }
    return words.filter(word => hits.has(word)).slice(0, limit)
        .map(word => ({ names: hits.get(word), meaning: spellings(word[to])[0], accepted: spellings(word[to]), kind: word.kind, note: word.note }));
}

const squeeze = text => text.toLowerCase().replace(/’/g, '\'').replace(/\s+/g, '');

/** Matched words whose fixed translation does not appear in the result. Spacing is not held against it. */
export function missedWords(translation, matched) {
    const text = squeeze(stripMarkers(translation));
    const plain = translation.toLowerCase().replace(/’/g, '\'');
    return matched.filter(word => !word.accepted.some(name => text.includes(squeeze(name)) || pattern(name.replace(/’/g, '\'')).test(plain))).map(word => `${word.names[0]} → ${word.meaning}`);
}

export function describeWord({ names, meaning, kind, note }) {
    return [`${names.join(', ')} = ${meaning}`, kind, note.replace(/\s*\n+\s*/g, ' / ')].filter(Boolean).join(' | ');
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

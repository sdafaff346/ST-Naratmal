// Backup file: settings, shared texts and everything kept per character. Chat data already lives in the chat file.
// Connection profiles are left out because they belong to one SillyTavern installation.

import { DEFAULTS, NUMBERS, SCOPE_TEXTS, STYLES, characterScope, clamp, commonScope, modernise, settings } from './store.js';
import { newCard, sameCard } from './cards.js';
import { newWord, sameWord } from './words.js';

const APP = 'naratmal-backup';
const APART = ['profile', 'helper', 'spare', 'common', 'characters'];
const CHOICES = { theme: ['auto', 'light', 'dark'], footnotes: ['off', 'few', 'many'], style: STYLES, pony: ['move', 'still', 'off'], footnoteMode: ['tap', 'below', 'end'], recent: [0, 10, 20, 50] };
const BOT = { origin: ['original', 'fan'], type: ['single', 'multi', 'sim', 'rpg'] };
const isObject = value => value && typeof value === 'object' && !Array.isArray(value);

export function makeBackup() {
    const { profile, helper, spare, common, characters, ...general } = settings();
    return JSON.stringify({ app: APP, version: 1, settings: general, common, characters }, null, 2);
}

function cleanScope(raw) {
    const scope = isObject(raw) ? raw : {};
    const list = (items, make, whole) => (Array.isArray(items) ? items : []).filter(isObject).map(make).filter(whole);
    const clean = {
        cards: list(scope.cards, newCard, card => card.name || card.koName),
        words: list(scope.words, newWord, word => word.source && word.target),
        bot: { origin: '', work: typeof scope.bot?.work === 'string' ? scope.bot.work : '', type: '' },
    };
    for (const [key, allowed] of Object.entries(BOT)) if (allowed.includes(scope.bot?.[key])) clean.bot[key] = scope.bot[key];
    clean.fixes = (Array.isArray(scope.fixes) ? scope.fixes : []).filter(item => isObject(item) && typeof item.before === 'string' && typeof item.after === 'string').map(({ before, after }) => ({ before, after }));
    for (const key of SCOPE_TEXTS) clean[key] = typeof scope[key] === 'string' ? scope[key] : '';
    return clean;
}

/** Checks a backup file and keeps only what this extension knows. */
export function readBackup(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('파일이 깨졌거나 백업 파일이 아니에요.');
    }
    if (!isObject(data) || data.app !== APP) throw new Error('나랏말 백업 파일이 아니에요.');
    if (data.version !== 1) throw new Error('더 새로운 나랏말에서 만든 백업이에요. 나랏말을 먼저 업데이트해 주세요.');
    // A missing part is not an empty one: taken as empty, it would wipe what is there.
    if (![data.settings, data.common, data.characters].every(isObject) || !Object.values(data.characters).every(isObject)) throw new Error('내용이 빠진 백업 파일이에요. 지금 설정과 서책은 그대로 두었어요.');
    const general = {};
    const old = modernise(data.settings);
    for (const [key, value] of Object.entries(DEFAULTS)) {
        const saved = old[key];
        if (APART.includes(key) || typeof saved !== typeof value || (CHOICES[key] && !CHOICES[key].includes(saved))) continue;
        general[key] = NUMBERS[key] ? clamp(key, saved) : saved;
    }
    const characters = Object.entries(data.characters)
        .filter(([avatar]) => avatar !== '__proto__').map(([avatar, scope]) => [avatar, cleanScope(scope)]);
    return { general, common: cleanScope(data.common), characters };
}

export function countBackup({ common, characters }) {
    const sum = key => characters.reduce((total, [, scope]) => total + scope[key].length, common[key].length);
    return { characters: characters.length, cards: sum('cards'), words: sum('words') };
}

const BOOK = 'naratmal-book';

/** One notebook as a file for others. What the user wrote about themselves or rewrote by hand stays home. */
export function makeShare(scope) {
    const { fixes, ...book } = cleanScope(scope);
    book.cards = book.cards.filter(card => card.name !== '{{user}}');
    return JSON.stringify({ app: BOOK, version: 1, book }, null, 2);
}

export function readShare(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('파일이 깨졌거나 서책 파일이 아니에요.');
    }
    if (!isObject(data) || data.app !== BOOK) throw new Error('나랏말 서책 파일이 아니에요.');
    if (data.version !== 1) throw new Error('더 새로운 나랏말에서 만든 서책이에요. 나랏말을 먼저 업데이트해 주세요.');
    return { ...cleanScope(data.book), fixes: [] };
}

/** Fills only the gaps of a notebook. */
export function addMissing(scope, extra) {
    for (const key of SCOPE_TEXTS) if (!scope[key].trim()) scope[key] = extra[key];
    for (const key of Object.keys(scope.bot)) scope.bot[key] ||= extra.bot[key];
    scope.fixes.push(...extra.fixes.filter(item => !scope.fixes.some(old => old.before === item.before)));
    scope.cards.push(...extra.cards.filter(card => !scope.cards.some(old => sameCard(old, card))));
    scope.words.push(...extra.words.filter(word => !scope.words.some(old => sameWord(old, word))));
}

/** @param {boolean} replace false only fills gaps; true makes everything as it was in the file */
export function applyBackup({ general, common, characters }, replace) {
    const data = settings();
    if (replace) Object.assign(data, general, { common, characters: Object.fromEntries(characters) });
    else {
        addMissing(commonScope(), common);
        for (const [avatar, scope] of characters) addMissing(characterScope(avatar, true), scope);
    }
}

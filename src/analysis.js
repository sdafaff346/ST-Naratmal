import { ctx } from './store.js';
import { buildInstruction, buildMeaning, buildOwnVoice, buildScan } from './prompt.js';
import { cardNames, describeCard, parseAnalysis, parseJson, sameCard, text } from './cards.js';
import { newWord, parseWords, sameWord } from './words.js';
import { helperProfile, request } from './request.js';

/** Names of the lorebooks in use here: the character's, the chat's, then the ones switched on everywhere. */
export async function bookNames(avatar, linked) {
    const { chatMetadata, SlashCommandParser } = ctx();
    const ask = async (name, ...args) => {
        try {
            return JSON.parse(await SlashCommandParser.commands[name].callback(...args));
        } catch {
            return [];
        }
    };
    return [...new Set([linked, ...await ask('getcharbook', { type: 'all' }, avatar), chatMetadata?.world_info, ...await ask('getglobalbooks', {}, '')])].filter(name => name && typeof name === 'string');
}

/** Lorebook text. The copy inside the card stands in when its linked book is missing. */
async function lore(avatar, data) {
    const entries = [];
    const linked = data.extensions?.world;
    let own = false;
    for (const name of await bookNames(avatar, linked)) {
        try {
            const found = Object.values((await ctx().loadWorldInfo?.(name))?.entries ?? {}).filter(entry => !entry.disable).map(entry => ({ keys: entry.key, content: entry.content }));
            entries.push(...found);
            if (name === linked && found.length) own = true;
        } catch { /* A deleted book is left out. */ }
    }
    if (!own) entries.unshift(...Object.values(data.character_book?.entries ?? {}).filter(entry => entry.enabled !== false));
    return entries.map(entry => `${[entry.keys ?? []].flat().join(', ')}: ${entry.content ?? ''}`).join('\n');
}

const LIMITS = { description: 14000, personality: 3000, scenario: 4000, first_mes: 5000, mes_example: 5000 };

/** Card text and lorebook of one character. */
async function about(avatar, bookLimit = 12000) {
    const context = ctx();
    const index = context.characters.findIndex(item => item.avatar === avatar);
    if (index < 0) throw new Error('캐릭터를 찾지 못했어요.');
    await context.unshallowCharacter?.(index);
    const character = ctx().characters[index];
    const data = character.data ?? character;
    const parts = [`Card name: ${character.name}`];
    for (const [field, limit] of Object.entries(LIMITS)) if (data[field]) parts.push(`[${field}]\n${String(data[field]).slice(0, limit)}`);
    const book = (await lore(avatar, data)).slice(0, bookLimit);
    if (book) parts.push(`[lorebook]\n${book}`);
    return { character, parts };
}

const fillNames = (text, name) => text.replace(/\{\{char\}\}/gi, () => name).replace(/\{\{user\}\}/gi, () => ctx().name1 || 'User');

/** A model that thinks at length may run out of room; then it is asked once more with more of it. */
async function ask(messages, signal, read) {
    const reply = await request(messages, signal, helperProfile());
    try {
        return read(reply);
    } catch {
        // Cut off or malformed; a failed connection never gets here.
        return read(await request(messages, signal, helperProfile(), { longer: true }));
    }
}

/** One note about the user, from what they typed themselves. */
export async function analyseUser(turns, target, signal) {
    const material = turns.slice(-30).map((text, index) => `[${index + 1}]\n${text.slice(0, 1500)}`).join('\n\n');
    const self = ctx().name1 || 'User';
    const [card] = (await ask(buildOwnVoice({ material, target, self }), signal, parseAnalysis)).cards;
    return card ? [{ ...card, name: '{{user}}', aliases: '', main: false, check: false }] : [];
}

/** The instruction out of a reply. Throws when it was cut off or is something else, so that it is asked for once more. */
export function parseInstruction(reply) {
    const clean = String(reply ?? '').replace(/<(think|thinking|thought|reasoning)\b[\s\S]*?<\/\1\s*>/gi, '');
    const found = [...clean.matchAll(/<instruction>([\s\S]*?)<\/instruction>/gi)].at(-1)?.[1].replace(/^\s*```\w*\n|\n```\s*$/g, '').trim();
    if (!found) throw new Error(/<instruction>/i.test(clean) ? '지시문이 쓰다가 끊겼어요. ‘세부’에서 응답 길이를 늘리거나 다시 시도해 주세요.' : '모델이 지시문을 쓰지 않았어요. 다시 하거나 ‘세부’에서 서책을 채울 모델을 바꿔 보세요.');
    return found;
}

/** @returns {{meaning: string, tone: string, kind: string, options: {target: string, feel: string}[], forms: string[]}} */
export function parseMeaning(reply) {
    const data = parseJson(reply);
    const list = value => Array.isArray(value) ? value : [];
    const options = list(data.options).map(item => ({ target: text(typeof item === 'string' ? item : item?.target), feel: text(item?.feel) })).filter(item => item.target).slice(0, 4);
    if (!options.length) throw new Error('AI가 번역할 말을 찾지 못했어요. 다시 물어보거나 직접 적어 주세요.');
    return { meaning: text(data.meaning), tone: text(data.tone), kind: newWord({ kind: data.kind }).kind, options, forms: list(data.forms).map(text).filter(Boolean).slice(0, 5) };
}

export const lookUp = (word, example, target, signal) => ask(buildMeaning({ word, example, target }), signal, parseMeaning);

/** One request holds it all: a character sheet and as much of the latest chat as fits. */
const GUIDE = { part: 60000, most: 1 };

/** @param {object} job see buildInstruction, plus avatar, count, cards and words */
export async function writeInstruction({ avatar, count, cards, words, ...job }, signal) {
    const { parts } = await scanMaterial(avatar, count, GUIDE);
    const known = [...cards.map(describeCard), words.map(word => `${word.source} = ${word.target}`).join('\n')].filter(Boolean).join('\n\n').slice(0, 8000);
    return ask(buildInstruction({ ...job, material: parts[0], known, self: ctx().name1 || 'User' }), signal, parseInstruction);
}

export const SCAN = { part: 40000, message: 4000, most: 6 };

/** Whole pieces of text put together into requests. When it is too much, the oldest chat goes first. */
export function pack(card, lines, { part, most } = SCAN) {
    const head = card.match(new RegExp(`[\\s\\S]{1,${part}}`, 'g')) ?? [];
    // The chat gets at least one request of its own, unless everything has to fit into a single one.
    let room = Math.max(most > 1 ? 1 : 0, most - head.length) * part + (head.length ? part - head.at(-1).length : 0);
    const kept = [];
    for (const line of [...lines].reverse()) {
        room -= line.length + 2;
        if (room < 0) break;
        kept.unshift(line);
    }
    const parts = [...head];
    for (const line of kept) {
        const last = parts.at(-1);
        if (last !== undefined && last.length + line.length + 2 <= part) parts[parts.length - 1] = `${last}\n\n${line}`;
        else parts.push(line);
    }
    // Uneven messages leave gaps, so one request more than planned may come out.
    return { parts, left: lines.length - kept.length };
}

/** @param {number} count messages from the end of the chat, 0 for all */
export async function scanMaterial(avatar, count, size = SCAN) {
    const { character, parts } = await about(avatar, size === SCAN ? 40000 : 12000);
    const chat = ctx().chat.filter(item => !item.is_system && item.mes?.trim());
    const lines = (count ? chat.slice(-count) : chat).map(item => `${item.name}: ${item.mes.slice(0, SCAN.message)}`);
    if (lines.length) lines[0] = `[chat]\n${lines[0]}`;
    const packed = pack(parts.join('\n\n'), lines, size);
    return { ...packed, parts: packed.parts.map(text => fillNames(text, character.name)) };
}

/**
 * Reads the material part by part and collects new people and new words. What was found stays when a later part fails.
 * @param {{parts: string[], cards: object[], words: object[], want: {cards: boolean, words: boolean, slang?: boolean}, target: string}} job cards and words: already known
 */
export async function scan({ parts, cards, words, want, target }, signal, onPart = () => {}) {
    const found = { cards: [], words: [], type: '', origin: '', work: '', failed: '' };
    const self = ctx().name1 || 'User';
    const isUser = card => cardNames(card).some(name => ['{{user}}', self.toLowerCase()].includes(name.toLowerCase()));
    for (const [index, material] of parts.entries()) {
        onPart(index, parts.length);
        const people = [...cards, ...found.cards].map(card => cardNames(card).join(', ')).join('\n');
        const known = [...words, ...found.words].map(word => word.source).join('\n');
        try {
            const read = await ask(buildScan({ material, people, words: known, want, target, self }), signal, reply => ({ ...parseAnalysis(reply), words: want.words || want.slang ? parseWords(reply, [...words, ...found.words]).filter(word => word.kind === 'slang' ? want.slang : want.words) : [] }));
            for (const key of ['type', 'origin', 'work']) found[key] ||= read[key];
            for (const word of read.words) if (!found.words.some(old => sameWord(old, word))) found.words.push(word);
            if (want.cards) for (const card of read.cards) if (!isUser(card) && ![...cards, ...found.cards].some(old => sameCard(old, card))) found.cards.push(card);
        } catch (error) {
            if (error.name === 'AbortError' || !(found.cards.length || found.words.length)) throw error;
            found.failed = error.message;
            break;
        }
    }
    return found;
}

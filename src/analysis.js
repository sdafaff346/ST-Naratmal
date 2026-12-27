import { ctx } from './store.js';
import { buildOwnVoice, buildScan } from './prompt.js';
import { cardNames, parseAnalysis, sameCard } from './cards.js';
import { parseWords, sameWord } from './words.js';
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

export const SCAN = { part: 40000, message: 4000, most: 6 };

/** Whole pieces of text put together into requests. When it is too much, the oldest chat goes first. */
export function pack(card, lines, { part, most } = SCAN) {
    const head = card.match(new RegExp(`[\\s\\S]{1,${part}}`, 'g')) ?? [];
    let room = Math.max(1, most - head.length) * part + (head.length ? part - head.at(-1).length : 0);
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
export async function scanMaterial(avatar, count) {
    const { character, parts } = await about(avatar, 40000);
    const chat = ctx().chat.filter(item => !item.is_system && item.mes?.trim());
    const lines = (count ? chat.slice(-count) : chat).map(item => `${item.name}: ${item.mes.slice(0, SCAN.message)}`);
    if (lines.length) lines[0] = `[chat]\n${lines[0]}`;
    const packed = pack(parts.join('\n\n'), lines);
    return { ...packed, parts: packed.parts.map(text => fillNames(text, character.name)) };
}

/**
 * Reads the material part by part and collects new people and new words. What was found stays when a later part fails.
 * @param {{parts: string[], cards: object[], words: object[], want: {cards: boolean, words: boolean}, target: string}} job cards and words: already known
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
            const read = await ask(buildScan({ material, people, words: known, want, target, self }), signal, reply => ({ ...parseAnalysis(reply), words: want.words ? parseWords(reply, [...words, ...found.words]) : [] }));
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

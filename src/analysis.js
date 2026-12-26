import { ctx, chatCharacters } from './store.js';
import { buildAnalysis, buildWordSearch } from './prompt.js';
import { cardNames, parseAnalysis } from './cards.js';
import { parseWords } from './words.js';
import { helperProfile, request } from './request.js';

const LIMITS = { description: 14000, personality: 3000, scenario: 4000, first_mes: 5000, mes_example: 5000 };

/** Card text, embedded lorebook and recent chat of one character. */
async function gather(avatar) {
    const context = ctx();
    const index = context.characters.findIndex(item => item.avatar === avatar);
    if (index < 0) throw new Error('캐릭터를 찾지 못했어요.');
    await context.unshallowCharacter?.(index);
    const character = ctx().characters[index];
    const data = character.data ?? character;
    const parts = [`Card name: ${character.name}`];
    for (const [field, limit] of Object.entries(LIMITS)) if (data[field]) parts.push(`[${field}]\n${data[field].slice(0, limit)}`);
    const book = (data.character_book?.entries ?? []).map(entry => `${(entry.keys ?? []).join(', ')}: ${entry.content ?? ''}`).join('\n').slice(0, 12000);
    if (book) parts.push(`[lorebook]\n${book}`);
    const inChat = chatCharacters().some(item => item.avatar === avatar);
    const recent = inChat ? ctx().chat.filter(item => !item.is_system && item.mes).slice(-12).map(item => `${item.name}: ${item.mes.slice(0, 2500)}`).join('\n\n') : '';
    if (recent) parts.push(`[recent_chat]\n${recent}`);
    return parts.join('\n\n').replaceAll('{{char}}', character.name).replaceAll('{{user}}', ctx().name1 || 'User');
}

/** A model that thinks at length may run out of room; then it is asked once more with more of it. */
async function ask(messages, signal, read) {
    const reply = await request(messages, signal, helperProfile());
    try {
        return read(reply);
    } catch {
        return read(await request(messages, signal, helperProfile(), { longer: true }));
    }
}

/** One note about the user, from what they typed themselves. */
export async function analyseUser(turns, target, signal) {
    const material = turns.slice(-30).map((text, index) => `[${index + 1}]\n${text.slice(0, 1500)}`).join('\n\n');
    const self = ctx().name1 || 'User';
    const [card] = (await ask(buildAnalysis({ material, target, mode: 'me', self }), signal, parseAnalysis)).cards;
    return card ? [{ ...card, name: '{{user}}', aliases: '', main: false, check: false }] : [];
}

/** @param {'profile'|'cards'|'people'} mode */
export async function analyse(avatar, mode, knownCards, target, signal) {
    const material = await gather(avatar);
    const known = mode === 'people' ? knownCards.map(card => cardNames(card).join(', ')).join('\n') : '';
    return ask(buildAnalysis({ material, known, target, mode }), signal, parseAnalysis);
}

/** Drafts for the word book, without the words that are already in it. */
export async function findWords(avatar, knownWords, target, signal) {
    const material = await gather(avatar);
    const known = knownWords.map(word => word.source).join('\n');
    return ask(buildWordSearch({ material, known, target }), signal, reply => parseWords(reply, knownWords));
}

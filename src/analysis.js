import { ctx, chatCharacters } from './store.js';
import { buildAnalysis } from './prompt.js';
import { cardNames, parseAnalysis } from './cards.js';
import { request } from './request.js';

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

/** @param {'profile'|'cards'|'people'} mode */
export async function analyse(avatar, mode, knownCards, target, signal) {
    const material = await gather(avatar);
    const known = mode === 'people' ? knownCards.map(card => cardNames(card).join(', ')).join('\n') : '';
    return parseAnalysis(await request(buildAnalysis({ material, known, target, mode }), signal));
}

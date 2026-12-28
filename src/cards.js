// Voice notes (말씨): how each person talks.

export const CARD_FIELDS = ['name', 'aliases', 'koName', 'level', 'endings', 'dialect', 'habits', 'address', 'tone', 'swear', 'swearStyle', 'examples'];

/** How hard someone swears in the translation. An empty choice follows the source. */
export const SWEARING = {
    none: 'never swears. Turn every swear word into a clean expression that keeps the anger, contempt or joke.',
    mild: 'swears only mildly. Tone strong swear words down to light, everyday ones and keep the attitude.',
    strong: 'swears hard. Where the source swears, insults, threatens or boasts, choose a rough, vivid swear word one step stronger than the source.',
    max: 'swears very hard. Where the source swears, insults, threatens, boasts or complains, use the coarsest expressions this person would really spit out, and let them carry the rhythm of the line.',
};

let counter = 0;
export function newCard(values = {}) {
    const card = { id: `c${Date.now().toString(36)}${(counter++).toString(36)}`, main: false, enabled: true, source: 'manual', check: false };
    for (const field of CARD_FIELDS) card[field] = text(values[field]);
    if (!Object.hasOwn(SWEARING, card.swear)) card.swear = '';
    for (const flag of ['main', 'enabled', 'check']) if (typeof values[flag] === 'boolean') card[flag] = values[flag];
    if (values.source === 'ai') card.source = 'ai';
    return card;
}

export function text(value) {
    if (Array.isArray(value)) return value.map(text).filter(Boolean).join('\n');
    if (value && typeof value === 'object') return Object.entries(value).map(([key, item]) => `${key}: ${text(item)}`).join('\n');
    return value === undefined || value === null ? '' : String(value).trim();
}

export const fillNames = (value, char = '', user = '') => String(value ?? '').replace(/\{\{char\}\}/gi, () => char).replace(/\{\{user\}\}/gi, () => user);

/** {{char}} and {{user}} stand for names until the note is used. */
export function withNames(card, char = '', user = '') {
    const filled = { ...card };
    for (const field of CARD_FIELDS) filled[field] = fillNames(card[field], char, user);
    return filled;
}

/** One-person bots use {{char}} for the main character, so the note survives a rename. */
export function useCharMacro(cards, char) {
    const at = Math.max(0, cards.findIndex(card => card.main || cardNames(card).some(name => name.toLowerCase() === char.toLowerCase())));
    return cards.map((card, index) => {
        if (index !== at || card.name === '{{char}}') return card;
        // The card title may differ from the name in the story; that name has to stay findable.
        const aliases = card.name.toLowerCase() === char.toLowerCase() ? card.aliases : [card.name, card.aliases].filter(Boolean).join(', ');
        return { ...card, name: '{{char}}', aliases };
    });
}

export function cardNames(card) {
    return [card.name, card.koName, ...String(card.aliases ?? '').split(/[,\n/、，]/)].map(name => name.trim()).filter(Boolean);
}

export function sameCard(a, b) {
    const names = new Set(cardNames(a).map(name => name.toLowerCase()));
    return cardNames(b).some(name => names.has(name.toLowerCase()));
}

/** Chat cards replace character cards for the same person. */
export function mergeCards(characterCards, chatCards) {
    const chat = chatCards.filter(card => card.enabled && cardNames(card).length);
    const rest = characterCards.filter(card => card.enabled && cardNames(card).length && !chat.some(other => sameCard(card, other)));
    return [...chat, ...rest];
}

function mentions(haystack, name) {
    if (!name) return false;
    const lower = name.toLowerCase();
    if (/^[\x00-\u024f]+$/.test(lower)) {
        const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?<![\\p{Script=Latin}\\d])${escaped}(?![\\p{Script=Latin}\\d])`, 'u').test(haystack);
    }
    return haystack.includes(lower);
}

/** Cards in order of how much they matter here. 4 speaks, 3 is in the text, 2 is a main character, 1 was there before. */
function rank(cards, { source, context = '', speaker = '' }) {
    const here = source.toLowerCase();
    const before = context.toLowerCase();
    const score = card => {
        const names = cardNames(card);
        if (names.some(name => name.toLowerCase() === speaker.toLowerCase())) return 4;
        if (names.some(name => mentions(here, name))) return 3;
        if (card.main) return 2;
        if (names.some(name => mentions(before, name))) return 1;
        return 0;
    };
    return cards.map((card, index) => ({ card, index, value: score(card) })).sort((a, b) => b.value - a.value || a.index - b.index);
}

const MOST = 8;

/** People who speak or are named in the text itself. */
export const presentCards = (cards, scene) => rank(cards, scene).filter(item => item.value >= 3).slice(0, MOST).map(item => item.card);

/** Only the people in the scene are sent. Without a match, the main cards (or the first few) stand in. */
export function pickCards(cards, { single = false, limit = MOST, ...scene }) {
    const ranked = rank(cards, scene);
    const picked = ranked.filter(item => item.value > 0);
    return (picked.length ? picked : ranked.slice(0, single ? 1 : 3)).slice(0, limit).map(item => item.card);
}

const LABELS = { aliases: 'Also called', koName: 'Name in translation', level: 'Speech level', endings: 'Typical endings', dialect: 'Dialect', habits: 'Verbal habits', address: 'How they address others', tone: 'Voice', examples: 'Example lines' };

function swearing({ swear, swearStyle }) {
    if (!swear && !swearStyle) return '';
    return ['Swearing:', SWEARING[swear], swearStyle && `Style: ${swearStyle.replace(/\n+/g, ' / ')}`].filter(Boolean).join(' ');
}

export function describeCard(card) {
    const lines = [`[${card.name || card.koName}]`];
    for (const [field, label] of Object.entries(LABELS)) if (card[field]) lines.push(`${label}: ${card[field].replace(/\n+/g, ' / ')}`);
    if (swearing(card)) lines.push(swearing(card));
    return lines.join('\n');
}

/** Finds the JSON object in a model reply. */
export function parseJson(reply) {
    const clean = String(reply ?? '').replace(/<(think|thinking|thought|reasoning)\b[\s\S]*?<\/\1\s*>/gi, '');
    // Words before the answer may hold {{user}}; the object itself starts with a quoted key.
    const start = clean.search(/\{\s*"/);
    const end = clean.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('AI 답변에서 분석 결과를 찾지 못했어요. 다시 시도해 주세요.');
    try {
        return JSON.parse(clean.slice(start, end + 1));
    } catch {
        throw new Error('AI 답변이 중간에 끊겼거나 형식이 깨졌어요. 응답 길이를 늘리거나 다시 시도해 주세요.');
    }
}

export function parseAnalysis(reply) {
    const data = parseJson(reply);
    const cards = (Array.isArray(data.cards) ? data.cards : [])
        .filter(card => card && typeof card === 'object' && text(card.name))
        .map(card => newCard({ ...card, main: card.main === true, enabled: true, source: 'ai', check: data.origin === 'fan' || card.check === true }));
    return {
        origin: ['original', 'fan'].includes(data.origin) ? data.origin : '',
        work: text(data.work),
        type: ['single', 'multi', 'sim', 'rpg'].includes(data.type) ? data.type : '',
        reason: text(data.reason),
        cards,
    };
}

// Settings (global and per character) live in extensionSettings, per-chat data in chatMetadata.

import { fillNames, mergeCards, withNames } from './cards.js';
import { mergeWords } from './words.js';

export const KEY = 'naratmal';
export const ctx = () => SillyTavern.getContext();

export const DEFAULTS = {
    enabled: true,
    autoIn: true,
    autoOut: false,
    target: 'Korean',
    model: 'American English',
    style: 'vivid',
    footnotes: 'few',
    footnoteMode: 'tap',
    notes: true,
    scene: true,
    learn: true,
    review: false,
    profile: '',
    helper: '',
    spare: '',
    maxTokens: 8192,
    timeout: 180,
    contextCount: 2,
    /** How many waiting messages one press translates, newest first; 0 for all. */
    recent: 0,
    skipTags: '',
    pony: 'move',
    theme: 'auto',
    /** The three steps for someone who is new here. */
    guide: true,
    /** Message icons kept outside the three dots, by name. */
    outside: '',
    inputIcon: true,
    common: {},
    characters: {},
};
export const NUMBERS = { contextCount: [0, 10], maxTokens: [512, 65536], timeout: [20, 900] };
export const clamp = (key, value) => Math.min(NUMBERS[key][1], Math.max(NUMBERS[key][0], Math.round(Number(value)) || NUMBERS[key][0]));
export const SCOPE_TEXTS = ['instruction', 'outInstruction', 'banned', 'dictionary'];

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);

export const STYLES = ['close', 'natural', 'vivid'];

/** Settings of versions before 0.8, where several switches did one job. Works on saved settings and on backup files. */
export function modernise(data) {
    const { freedom, humor, punch, mascot, motion } = data;
    if (typeof data.style !== 'string' && typeof freedom === 'number') data.style = freedom <= 2 ? 'close' : freedom === 3 && humor === 'keep' ? 'natural' : 'vivid';
    if (punch === true) data.review = true;
    if (typeof data.pony !== 'string' && (mascot === false || motion === false)) data.pony = mascot === false ? 'off' : 'still';
    if (data.footnoteMode === 'off') Object.assign(data, { footnoteMode: 'tap', footnotes: 'off' });
    for (const key of ['freedom', 'humor', 'punch', 'mascot', 'motion']) delete data[key];
    return data;
}

export function settings() {
    const all = ctx().extensionSettings;
    if (!isObject(all[KEY])) all[KEY] = {};
    const data = modernise(all[KEY]);
    for (const [key, value] of Object.entries(DEFAULTS)) {
        if (typeof data[key] !== typeof value || (isObject(value) && !isObject(data[key]))) data[key] = structuredClone(value);
    }
    return data;
}

export const saveSettings = () => ctx().saveSettingsDebounced();

function fill(data) {
    for (const key of SCOPE_TEXTS) if (typeof data[key] !== 'string') data[key] = '';
    if (!Array.isArray(data.cards)) data.cards = [];
    if (!Array.isArray(data.words)) data.words = [];
    if (!Array.isArray(data.fixes)) data.fixes = [];
    if (!isObject(data.language)) data.language = { target: '', model: '' };
    if (!isObject(data.fresh)) data.fresh = { cards: false, words: false };
    if (!isObject(data.bot)) data.bot = { origin: '', work: '', type: '' };
    return data;
}

const empty = () => fill({});

export const commonScope = () => fill(settings().common);

export function characterScope(avatar, create = false) {
    if (!avatar) return empty();
    const { characters } = settings();
    if (!Object.hasOwn(characters, avatar)) {
        if (!create) return empty();
        characters[avatar] = {};
    }
    return fill(characters[avatar]);
}

export function chatScope(create = false) {
    const metadata = ctx().chatMetadata;
    if (!metadata) return empty();
    if (!isObject(metadata[KEY])) {
        if (!create) return empty();
        metadata[KEY] = {};
    }
    return fill(metadata[KEY]);
}

/** Each chat may have its own pair of languages; an empty one follows the default. */
export function languages() {
    const { language } = chatScope();
    return { target: language.target || settings().target, model: language.model || settings().model };
}

export const saveChatScope = () => ctx().saveMetadata();

export function renameCharacter(from, to) {
    const { characters } = settings();
    if (from === to || !Object.hasOwn(characters, from)) return;
    characters[to] = characters[from];
    delete characters[from];
    saveSettings();
}

/** Characters in the open chat: one, or every group member. */
export function chatCharacters() {
    const context = ctx();
    if (context.groupId) {
        const members = context.groups.find(group => group.id === context.groupId)?.members ?? [];
        return members.map(avatar => context.characters.find(item => item.avatar === avatar)).filter(Boolean);
    }
    const one = context.characters[context.characterId];
    return one ? [one] : [];
}

/** The character who wrote a message; every member when that is unclear. */
export function speakersOf(message) {
    const members = chatCharacters();
    if (members.length < 2 || message.is_user) return members;
    const own = members.filter(item => message.original_avatar ? item.avatar === message.original_avatar : item.name === message.name);
    return own.length ? own : members;
}

/** Everything that applies to one message. */
export function resolveScopes(message) {
    const members = chatCharacters();
    const speakers = speakersOf(message);
    const common = commonScope();
    const own = speakers.map(item => characterScope(item.avatar));
    const everyone = members.map(item => characterScope(item.avatar));
    const chat = chatScope();
    const field = name => ({ common: common[name], character: own.map(scope => scope[name]).filter(text => text.trim()).join('\n'), chat: chat[name] });
    // {{char}} in a character's own text is that character; elsewhere it is whoever speaks.
    const names = speakers.map(item => item.name).join(', ');
    const told = name => ({
        common: fillNames(common[name], names, ctx().name1),
        character: own.map((scope, index) => fillNames(scope[name], speakers[index].name, ctx().name1)).filter(text => text.trim()).join('\n'),
        chat: fillNames(chat[name], names, ctx().name1),
    });
    const bot = own.map(scope => scope.bot).find(item => item.type || item.origin) ?? { origin: '', work: '', type: '' };
    return {
        instructions: told('instruction'),
        outInstructions: told('outInstruction'),
        banned: Object.values(field('banned')),
        dictionaries: Object.values(field('dictionary')),
        // The closer book wins: this chat, then the character, then all chats.
        cards: mergeCards(mergeCards(
            common.cards.map(card => withNames(card, speakers[0]?.name, ctx().name1)),
            chat.fresh.cards ? [] : members.flatMap((item, index) => everyone[index].cards.map(card => withNames(card, item.name, ctx().name1))),
        ), chat.cards.map(card => withNames(card, speakers[0]?.name, ctx().name1))),
        words: mergeWords(mergeWords(common.words, chat.fresh.words ? [] : everyone.flatMap(scope => scope.words)), chat.words),
        fixes: [...own.flatMap(scope => scope.fixes), ...chat.fixes],
        bot: { ...bot, type: bot.type || (members.length > 1 ? 'multi' : '') },
    };
}

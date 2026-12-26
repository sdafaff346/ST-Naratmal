// Settings (global and per character) live in extensionSettings, per-chat data in chatMetadata.

export const KEY = 'naratmal';
export const ctx = () => SillyTavern.getContext();

const DEFAULTS = {
    enabled: true,
    autoIn: true,
    autoOut: false,
    target: 'Korean',
    model: 'English',
    freedom: 3,
    footnotes: 'few',
    footnoteMode: 'tap',
    notes: true,
    review: false,
    profile: '',
    maxTokens: 8192,
    timeout: 180,
    contextCount: 2,
    skipTags: '',
    mascot: true,
    motion: true,
    common: {},
    characters: {},
};
const SCOPE_TEXTS = ['instruction', 'outInstruction', 'banned', 'dictionary'];

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);

export function settings() {
    const all = ctx().extensionSettings;
    if (!isObject(all[KEY])) all[KEY] = {};
    const data = all[KEY];
    for (const [key, value] of Object.entries(DEFAULTS)) {
        if (typeof data[key] !== typeof value || (isObject(value) && !isObject(data[key]))) data[key] = structuredClone(value);
    }
    return data;
}

export const saveSettings = () => ctx().saveSettingsDebounced();

function fill(data) {
    for (const key of SCOPE_TEXTS) if (typeof data[key] !== 'string') data[key] = '';
    if (!Array.isArray(data.cards)) data.cards = [];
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

/** Everything that applies to one message. */
export function resolveScopes(message) {
    const members = chatCharacters();
    let speakers = members;
    if (members.length > 1 && !message.is_user) {
        const own = members.filter(item => message.original_avatar ? item.avatar === message.original_avatar : item.name === message.name);
        if (own.length) speakers = own;
    }
    const common = commonScope();
    const own = speakers.map(item => characterScope(item.avatar));
    const everyone = members.map(item => characterScope(item.avatar));
    const chat = chatScope();
    const field = name => ({ common: common[name], character: own.map(scope => scope[name]).filter(text => text.trim()).join('\n'), chat: chat[name] });
    const bot = own.map(scope => scope.bot).find(item => item.type || item.origin) ?? { origin: '', work: '', type: '' };
    return {
        instructions: field('instruction'),
        outInstructions: field('outInstruction'),
        banned: Object.values(field('banned')),
        dictionaries: Object.values(field('dictionary')),
        characterCards: everyone.flatMap(scope => scope.cards),
        chatCards: chat.cards,
        bot: { ...bot, type: bot.type || (members.length > 1 ? 'multi' : '') },
    };
}

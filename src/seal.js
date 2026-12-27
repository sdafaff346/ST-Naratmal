// Protects code, tags, images, URLs and macros from the translator.
// Everything is matched in one pass, so protected pieces never nest.

const OPEN = '⟦';
const CLOSE = '⟧';
const TOKEN = /⟦\s*(\d+)\s*⟧/g;

const PATTERNS = [
    '(?:```|~~~)[\\s\\S]*?(?:```|~~~|$)',
    '<!--[\\s\\S]*?(?:-->|$)',
    '<(style|script|svg|iframe|video|audio|picture)\\b[\\s\\S]*?</\\1\\s*>',
    '!\\[[^\\]]*\\]\\([^)]*\\)',
    '`[^`\\n]+`',
    '\\{\\{[\\s\\S]*?\\}\\}',
    'https?://[^\\s<>"\')\\]]+',
    '(?:</?[a-zA-Z][^<>]*>[ \\t]*)+',
];

const PROSE = /^`(?!`)[^`\n{}<>=;]*(?:\p{L}[\p{L}'’]*[,.!?…]*\s+\p{L}[\p{L}'’]*[,.!?…]*\s+\p{L}|[\u3040-\u30ff\u3400-\u9fff]{4})[^`\n]*`$/u;

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** @returns {{text: string, pieces: string[]}} */
export function seal(source, skipTags = []) {
    const custom = skipTags
        .map(tag => tag.trim().replace(/[<>/]/g, ''))
        .filter(Boolean)
        .map(tag => `<${escapeRegExp(tag)}\\b[^>]*>[\\s\\S]*?</${escapeRegExp(tag)}\\s*>`);
    // A literal ⟦0⟧ in the source would be mistaken for ours, so it is sealed too.
    // Custom patterns have no groups and go first, so the \1 back-reference stays valid.
    const pattern = new RegExp(['⟦\\d+⟧', ...custom, ...PATTERNS].join('|'), 'gi');
    const pieces = [];
    const hide = value => value.replace(pattern, match => {
        // Role-play often writes thoughts and phone messages between backticks; those are prose, not code.
        if (PROSE.test(match)) return `\`${hide(match.slice(1, -1))}\``;
        const tail = match.match(/[ \t]+$/)?.[0] ?? '';
        pieces.push(tail ? match.slice(0, -tail.length) : match);
        return `${OPEN}${pieces.length - 1}${CLOSE}${tail}`;
    });
    return { text: hide(String(source)), pieces };
}

export function missingSeals(text, pieces) {
    const seen = new Set([...text.matchAll(TOKEN)].map(match => Number(match[1])));
    return pieces.map((_, index) => index).filter(index => !seen.has(index));
}

/** Puts the protected pieces back. Lost ones return next to their neighbour; duplicates are dropped. */
export function unseal(text, pieces) {
    let result = text;
    for (const index of missingSeals(text, pieces)) {
        const token = `${OPEN}${index}${CLOSE}`;
        const block = pieces[index].includes('\n');
        const previous = index > 0 ? new RegExp(`⟦\\s*${index - 1}\\s*⟧`) : null;
        const next = new RegExp(`⟦\\s*${index + 1}\\s*⟧`);
        const gap = block ? '\n\n' : '';
        if (previous?.test(result)) result = result.replace(previous, found => `${found}${gap}${token}`);
        else if (next.test(result)) result = result.replace(next, found => `${token}${gap}${found}`);
        else result = `${result}${block ? '\n\n' : ' '}${token}`;
    }
    const used = new Set();
    return result.replace(TOKEN, (_, number) => {
        const index = Number(number);
        if (used.has(index) || index >= pieces.length) return '';
        used.add(index);
        return pieces[index];
    });
}

export function withoutSeals(text) {
    return text.replace(TOKEN, ' ');
}

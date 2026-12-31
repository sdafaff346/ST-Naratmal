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

function patternFor(skipTags) {
    const custom = skipTags
        .map(tag => tag.trim().replace(/[<>/]/g, ''))
        .filter(Boolean)
        .map(tag => `<${escapeRegExp(tag)}\\b[^>]*>[\\s\\S]*?</${escapeRegExp(tag)}\\s*>`);
    // A literal ⟦0⟧ in the source would be mistaken for ours, so it is sealed too.
    // Custom patterns have no groups and go first, so the \1 back-reference stays valid.
    return new RegExp(['⟦\\d+⟧', '\uE000\\d+\uE001', ...custom, ...PATTERNS].join('|'), 'gi');
}

/** Where seal() hides something. @returns {[number, number][]} */
export function sealedRanges(source, skipTags = [], offset = 0) {
    return [...source.matchAll(patternFor(skipTags))].flatMap(({ 0: match, index }) => PROSE.test(match)
        ? sealedRanges(match.slice(1, -1), skipTags, offset + index + 1) : [[offset + index, offset + index + match.length]]);
}

/**
 * @param {[number, number][]} keep more pieces to hide, in order and outside of what is hidden anyway
 * @returns {{text: string, pieces: string[]}}
 */
export function seal(source, skipTags = [], keep = []) {
    const pattern = patternFor(skipTags);
    const pieces = [];
    const hide = value => value.replace(pattern, match => {
        // Role-play often writes thoughts and phone messages between backticks; those are prose, not code.
        const kept = match.match(/^\uE000(\d+)\uE001$/);
        if (kept) return `${OPEN}${pieces.push(String(source).slice(...keep[kept[1]])) - 1}${CLOSE}`;
        if (PROSE.test(match)) return `\`${hide(match.slice(1, -1))}\``;
        const tail = match.match(/[ \t]+$/)?.[0] ?? '';
        pieces.push(tail ? match.slice(0, -tail.length) : match);
        return `${OPEN}${pieces.length - 1}${CLOSE}${tail}`;
    });
    let marked = String(source);
    for (const [index, [from, to]] of [...keep.entries()].reverse()) marked = `${marked.slice(0, from)}\uE000${index}\uE001${marked.slice(to)}`;
    return { text: hide(marked), pieces };
}

/** What stood on a line of its own does so again: a panel glued to a sentence is no longer drawn. */
export function ownLines(text, source) {
    let result = text;
    for (const [, index] of source.matchAll(/^[ \t]*⟦(\d+)⟧[ \t]*$/gm)) {
        result = result.replace(new RegExp(`([^\\n]*)(⟦\\s*${index}\\s*⟧)([^\\n]*)`), (_, before, token, after) => `${before.trim() ? `${before.trimEnd()}\n` : before}${token}${after.trim() ? `\n${after.trimStart()}` : after}`);
    }
    return result;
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

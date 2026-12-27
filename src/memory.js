// What earlier translations of this chat teach the next one: who speaks how to whom, and how the user rewrites lines.

export function parseScene(text) {
    return String(text ?? '').split('\n').map(line => line.replace(/^[-*•\s]+/, '').split('||').map(part => part.trim()))
        .filter(([pair, level]) => /->|→/.test(pair ?? '') && level)
        .slice(0, 6).map(([pair, level, sense = '']) => ({ pair: pair.replace(/\s*(?:->|→)\s*/, ' → '), level, sense }));
}

/** One line per pair of people. Later lists win. */
export function mergeLevels(...lists) {
    const pairs = new Map();
    for (const { pair, level } of lists.flat()) {
        const key = pair.toLowerCase();
        pairs.delete(key);
        pairs.set(key, { pair, level });
    }
    return [...pairs.values()].slice(-8);
}

const clip = text => text.length > 300 ? `${text.slice(0, 300)}…` : text;

/** Lines the user rewrote, as [before, after]. Lines that were only added or removed teach nothing. */
export function rewrittenLines(before, after) {
    const lines = text => text.split('\n').map(line => line.trim()).filter(Boolean);
    const [old, now] = [lines(before), lines(after)];
    if (old.length !== now.length) {
        const gone = old.filter(line => !now.includes(line));
        const come = now.filter(line => !old.includes(line));
        return gone.length === come.length ? gone.map((line, index) => [clip(line), clip(come[index])]) : [];
    }
    return old.flatMap((line, index) => line === now[index] ? [] : [[clip(line), clip(now[index])]]);
}

/** Adds rewritten lines to a list kept for a character. The newest are last; a line rewritten again replaces its older form. */
export function addFixes(list, pairs, most = 40) {
    for (const [before, after] of pairs) {
        const old = list.findIndex(item => item.before === before || item.after === before);
        const first = old >= 0 ? list.splice(old, 1)[0].before : before;
        if (first !== after) list.push({ before: first, after });
    }
    list.splice(0, Math.max(0, list.length - most));
}

/** Lines rewritten before 0.9 are only in the chat. @param {object[]} records newest first */
export function corrections(records, limit = 6) {
    const found = [];
    for (const record of records) {
        const draft = record.manual && !record.taught && record.past?.find(item => !item.manual);
        if (draft) found.push(...rewrittenLines(draft.text, record.text));
        if (found.length >= limit) break;
    }
    return found.slice(0, limit);
}

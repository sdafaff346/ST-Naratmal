export function parseBanned(texts) {
    const words = texts.flatMap(text => String(text ?? '').split(/[\n,]/)).map(word => word.trim()).filter(Boolean);
    return [...new Map(words.map(word => [word.toLowerCase(), word])).values()];
}

/** Latin words need borders, or "hell" would be found in "hello". Others take particles, so any place counts. */
export function findBanned(text, words) {
    const lower = text.toLowerCase();
    return words.filter(word => {
        const low = word.toLowerCase();
        if (!/^[a-z\u00c0-\u024f][\x20-\u024f]*$/.test(low)) return lower.includes(low);
        return new RegExp(`(?<!\\p{Script=Latin})${low.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:'?s|es|d|ed|ing)?(?!\\p{Script=Latin})`, 'u').test(lower);
    });
}

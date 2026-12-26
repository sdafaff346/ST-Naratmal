export function parseBanned(texts) {
    const words = texts.flatMap(text => String(text ?? '').split(/[\n,]/)).map(word => word.trim()).filter(Boolean);
    return [...new Map(words.map(word => [word.toLowerCase(), word])).values()];
}

export function findBanned(text, words) {
    const lower = text.toLowerCase();
    return words.filter(word => lower.includes(word.toLowerCase()));
}

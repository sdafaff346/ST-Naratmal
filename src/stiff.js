// Signs of Korean that was carried over word by word. A few are normal in any novel; a crowd of them is not.

const SIGNS = {
    그녀: /(?<![가-힣])그녀(?=[은는이가의를도와에\s])/g,
    그: /(?<![가-힣])그(?:는|가|의|를|에게)(?=\s)/g,
    당신: /(?<![가-힣])당신(?=[은는이가의을도과에\s])/g,
    '~는 것이다': /[는은던] 것이(?:었)?다/g,
    '~에 의해': /에 의해/g,
};
export const STIFF_ENOUGH = 1;
const LEAST = 4;
/** One sign for this many Korean letters is too many. */
const ROOM = 70;

/** The signs that crowd the text, or an empty list when it reads well enough. wanted: what the user wrote down; a word they ask for is no fault. */
export function stiffness(text, wanted = '') {
    const found = Object.entries(SIGNS).filter(([name]) => name === '그' || !wanted.includes(name)).map(([name, pattern]) => [name, (text.match(pattern) ?? []).length]).filter(([, count]) => count);
    const total = found.reduce((sum, [, count]) => sum + count, 0);
    const letters = (text.match(/[가-힣]/g) ?? []).length;
    return total >= LEAST && total * ROOM > letters ? found.sort((a, b) => b[1] - a[1]).map(([name]) => name) : [];
}

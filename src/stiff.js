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
/** "Use a name instead of 그녀" asks for the check, not against it. */
const AGAINST = /대신|않|말\s*(?:것|고|아)|마세요|마라|빼|피하|피해|금지|생략|줄[여이]|없이|avoid|never|don['’]?t|do not|omit|instead/i;
const asksFor = (name, wanted) => wanted.split('\n').some(line => line.includes(name) && !AGAINST.test(line));

export function stiffness(text, wanted = '') {
    const found = Object.entries(SIGNS).filter(([name]) => name === '그' || !asksFor(name, wanted)).map(([name, pattern]) => [name, (text.match(pattern) ?? []).length]).filter(([, count]) => count);
    const total = found.reduce((sum, [, count]) => sum + count, 0);
    const letters = (text.match(/[가-힣]/g) ?? []).length;
    return total >= LEAST && total * ROOM > letters ? found.sort((a, b) => b[1] - a[1]).map(([name]) => name) : [];
}

// Paragraph pairs: a text and its translation laid side by side piece by piece, and two translations put together from chosen pieces.

import { cleanMarkers, shiftMarkers } from './footnotes.js';

const FENCE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$))/g;
const GAPS = [/(\n[^\S\n]*\n\s*)/, /(\n\s*)/];

/** Changes a text everywhere but inside code fences. */
export const outsideFences = (text, change) => text.split(FENCE).map((piece, index) => index % 2 ? piece : change(piece)).join('');

/** Pieces and the gaps between them. A code fence stays in one piece. */
export function cut(text, gap = GAPS[0]) {
    const fences = [];
    const flat = text.replace(FENCE, fence => `\u0001${fences.push(fence) - 1}\u0001`);
    const back = value => value.replace(/\u0001(\d+)\u0001/g, (_, index) => fences[index]);
    const list = flat.split(gap);
    return { parts: list.filter((_, index) => index % 2 === 0).map(back), gaps: list.filter((_, index) => index % 2) };
}

export const join = ({ parts, gaps }) => parts.map((part, index) => part + (gaps[index] ?? '')).join('');

/** Cuts several texts the same way: by paragraphs, else by lines, else each one whole. */
export function align(...texts) {
    for (const gap of GAPS) {
        const all = texts.map(text => cut(text.trim(), gap));
        if (all.every(({ parts }) => parts.length === all[0].parts.length)) return all;
    }
    return texts.map(text => ({ parts: [text.trim()], gaps: [] }));
}

/**
 * @param {{text: string, footnotes?: string[]}} left
 * @param {{text: string, footnotes?: string[]}} right
 * @param {boolean[]} picks true takes that piece from the right
 */
export function mix(left, right, picks) {
    const [one, two] = align(left.text, right.text);
    const first = left.footnotes ?? [];
    const notes = [...first, ...right.footnotes ?? []].map((text, index) => ({ number: index + 1, text }));
    const parts = one.parts.map((part, index) => picks[index] ? shiftMarkers(two.parts[index], first.length) : part);
    return cleanMarkers(join({ parts, gaps: one.gaps }), notes);
}

// Footnotes: ⟦n1⟧ markers in the stored text, turned into quiet markup only for display.

const MARKER = /[ \t]*⟦\s*n\s*(\d+)\s*⟧/gi;
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const small = number => String(number).replace(/\d/g, digit => SUPERSCRIPT[digit]);
const escapeHtml = text => text.replace(/[&<>"'*_~`[\]\\$]/g, char => `&#${char.charCodeAt(0)};`);

export function parseFootnotes(text) {
    return String(text ?? '').split('\n').map(line => line.match(/^\s*(?:⟦?\s*n?\s*)(\d+)\s*⟧?[.):]?\s*\|\|\s*(.+)$/i))
        .filter(Boolean).map(match => ({ number: Number(match[1]), text: match[2].trim() }));
}

export function markerNumbers(text) {
    return [...text.matchAll(MARKER)].map(match => Number(match[1]));
}

/** Drops markers without a note and notes without a marker, then numbers from 1 in reading order. */
export function cleanMarkers(text, footnotes) {
    const byNumber = new Map(footnotes.map(note => [note.number, note.text]));
    const kept = [];
    const used = new Set();
    const result = text.replace(MARKER, (_, raw) => {
        const number = Number(raw);
        if (!byNumber.has(number) || used.has(number)) return '';
        used.add(number);
        kept.push(byNumber.get(number));
        return `⟦n${kept.length}⟧`;
    });
    return { text: result, footnotes: kept };
}

export function shiftMarkers(text, amount) {
    return amount ? text.replace(MARKER, (_, number) => `⟦n${Number(number) + amount}⟧`) : text;
}

/** Gives the markers of a text new numbers. @param {Map<number, number>} numbers */
export const renumber = (text, numbers) => text.replace(MARKER, (_, number) => `⟦n${numbers.get(Number(number)) ?? number}⟧`);

export function stripMarkers(text) {
    return text.replace(MARKER, '');
}

/**
 * @param {'tap'|'below'|'end'|'off'} mode tap: small number, note opens on tap. below: under the paragraph. end: folded at the end.
 * @param {boolean} plain true when SillyTavern shows HTML tags as text
 */
export function renderFootnotes(text, footnotes, mode, plain = false) {
    if (!footnotes?.length || mode === 'off') return stripMarkers(text);
    const mark = number => plain ? small(number) : `<sup class="nrt-fn" title="${escapeHtml(footnotes[number - 1])}">${number}</sup>`;
    const line = number => plain ? `${small(number)} ${footnotes[number - 1]}` : `<small class="nrt-fn-line">${number}. ${escapeHtml(footnotes[number - 1])}</small>`;
    const put = value => value.replace(MARKER, (_, number) => footnotes[number - 1] ? mark(Number(number)) : '');
    const everything = footnotes.map((_, index) => index + 1);

    if (mode === 'below') {
        // Paragraphs inside a code fence are never touched: a fence never holds markers.
        return text.split(/(\n\s*\n)/).map(part => {
            const numbers = markerNumbers(part);
            return numbers.length ? `${put(part)}\n\n${numbers.map(line).join(plain ? '\n' : '<br>')}` : part;
        }).join('');
    }
    if (mode === 'end' || plain) {
        const list = everything.map(line).join(plain ? '\n' : '<br>');
        return `${put(text)}\n\n${plain ? list : `<details class="nrt-fn-list"><summary>역주 ${footnotes.length}개</summary>${list}</details>`}`;
    }
    return put(text);
}

/** Opens or closes the note of a small number, right under its paragraph. */
export function toggleFootnote(mark, record) {
    const note = record?.footnotes?.[Number(mark.textContent) - 1];
    if (!note) return;
    const block = mark.closest('p, li, blockquote, h1, h2, h3, h4, td, div') ?? mark.parentElement;
    const open = block.nextElementSibling?.classList.contains('nrt-note') ? block.nextElementSibling : null;
    const number = mark.textContent;
    open?.remove();
    if (open?.dataset.number === number) return;
    const line = document.createElement('div');
    line.className = 'nrt-note';
    line.dataset.number = number;
    line.textContent = `${number}. ${note}`;
    if (block.classList.contains('mes_text')) block.append(line);
    else block.after(line);
}

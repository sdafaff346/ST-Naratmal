import { missingSeals, seal, unseal, withoutSeals } from './seal.js';
import { detectLanguages, languageCode, looksUntranslated } from './language.js';
import { buildReview, buildTranslation } from './prompt.js';
import { matchHints, matchUserTerms } from './lexicon.js';
import { findBanned } from './banned.js';
import { cleanMarkers, markerNumbers, parseFootnotes, shiftMarkers } from './footnotes.js';

const CHUNK = 7000;
const lettersIn = text => /\p{L}/u.test(withoutSeals(text));

/** Splits very long text at blank lines (or line breaks) so a reply is not cut off. */
export function splitText(text, limit = CHUNK) {
    if (text.length <= limit) return [text];
    const parts = [];
    let current = '';
    for (const piece of text.split(/(\n\s*\n|\n)/)) {
        if (current && current.length + piece.length > limit) {
            parts.push(current);
            current = '';
        }
        current += piece;
    }
    if (current) parts.push(current);
    return parts;
}

export function parseReply(reply) {
    const clean = String(reply ?? '').replace(/<(think|thinking|thought|reasoning)\b[\s\S]*?<\/\1\s*>/gi, '').trim();
    if (!clean) throw new Error('모델이 빈 답을 보냈어요.');
    const notesText = clean.match(/<notes>([\s\S]*?)(?:<\/notes>|(?=<translation>))/i)?.[1] ?? '';
    const notes = notesText.split('\n').map(line => line.replace(/^[-*\d.\s]+(?=\S)/, match => /\d/.test(match) && !/[.]/.test(match) ? match : '').split('||').map(part => part.trim()))
        .filter(parts => parts.length >= 2 && parts[0] && parts[1])
        .slice(0, 8).map(([source, meaning, used = '']) => ({ source, meaning, used }));
    const footnotes = parseFootnotes(clean.match(/<footnotes>([\s\S]*?)(?:<\/footnotes>|$)/i)?.[1]);
    const start = clean.search(/<translation>/i);
    if (start >= 0) {
        const body = clean.slice(start + '<translation>'.length);
        const end = body.toLowerCase().lastIndexOf('</translation>');
        if (end < 0) throw Object.assign(new Error('답이 중간에 끊겼어요. 응답 길이를 늘려 주세요.'), { fatal: true });
        return { text: body.slice(0, end).trim(), notes, footnotes };
    }
    if (/<notes>/i.test(clean) && !/<\/notes>/i.test(clean)) throw Object.assign(new Error('답이 중간에 끊겼어요. 응답 길이를 늘려 주세요.'), { fatal: true });
    return { text: clean.replace(/<(notes|footnotes)>[\s\S]*?(?:<\/\1>|$)/gi, '').replace(/<\/translation>/i, '').trim(), notes, footnotes };
}

/** Returns a reason for rejection, or an empty string. */
function problem(text, source, pieces, target, banned) {
    if (!text) return { why: 'the translation was empty', hard: true, message: '번역이 비어 있어요.' };
    if (looksUntranslated(withoutSeals(text), target)) return { why: 'the output was not in the target language', hard: true, message: '모델이 번역하지 않거나 거절했어요.' };
    const length = withoutSeals(source).trim().length;
    if (length > 400 && withoutSeals(text).trim().length < length * 0.15) return { why: 'most of the source was left out', hard: true, message: '번역에서 내용이 많이 빠졌어요.' };
    const expected = missingSeals(source, pieces);
    const lost = missingSeals(text, pieces).filter(index => !expected.includes(index));
    if (lost.length) return { why: `these markers were missing: ${lost.map(index => `⟦${index}⟧`).join(' ')}` };
    const lines = value => value.split('\n').filter(line => line.trim()).length;
    if (lines(source) >= 4 && lines(text) < lines(source) * 0.6) return { why: 'paragraphs or lines were merged or left out' };
    const words = findBanned(withoutSeals(text), banned);
    if (words.length) return { why: `it used forbidden words: ${words.join(', ')}` };
    return null;
}

/**
 * Translates one message.
 * @param {object} job see buildTranslation, plus skipTags, dictionaries and review
 * @param {(messages: object[]) => Promise<string>} request
 */
export async function translate(job, request, onStep = () => {}) {
    const { text: sealed, pieces } = seal(job.source, job.skipTags);
    if (!lettersIn(sealed)) return { text: job.source, notes: [], footnotes: [], leftover: [], nothing: true };
    const target = languageCode(job.target);
    const banned = job.banned ?? [];
    const parts = splitText(sealed);
    const done = [];
    const notes = [];
    const footnotes = [];

    for (const [index, raw] of parts.entries()) {
        if (!lettersIn(raw)) {
            done.push(raw);
            continue;
        }
        const lead = raw.match(/^\s*/)[0];
        const tail = raw.match(/\s*$/)[0];
        const source = raw.trim();
        const plain = withoutSeals(source);
        const languages = detectLanguages(plain);
        const part = {
            ...job,
            source,
            languages,
            terms: matchUserTerms(plain, job.dictionaries ?? []),
            hints: matchHints(plain, languages),
            context: index ? `${job.context ?? ''}\n[just before this passage]\n${parts[index - 1].slice(-600)}\n=> ${done[index - 1].slice(-600)}` : job.context,
        };
        onStep({ step: 'translate', index, total: parts.length });
        let best = null;
        let failure = null;
        for (let attempt = 0; attempt < 2; attempt++) {
            let reply;
            try {
                reply = parseReply(await request(buildTranslation({ ...part, correction: failure?.why })));
            } catch (error) {
                // A failed retry must not throw away a usable first attempt.
                if (best && error.name !== 'AbortError') break;
                if (error.fatal || error.name === 'AbortError' || error.request || attempt) throw error;
                failure = { why: 'the reply was empty or malformed' };
                continue;
            }
            failure = problem(reply.text, source, pieces, target, banned);
            if (!failure) { best = reply; break; }
            if (!failure.hard && (!best || findBanned(reply.text, banned).length <= findBanned(best.text, banned).length)) best = reply;
        }
        if (!best) throw new Error(failure?.message ?? '번역하지 못했어요.');

        if (job.review) {
            onStep({ step: 'review', index, total: parts.length });
            try {
                const reviewed = parseReply(await request(buildReview(part, best.text))).text;
                const ratio = reviewed.length / Math.max(1, best.text.length);
                // Verified edit: anything suspicious rolls back to the first draft.
                if (!problem(reviewed, source, pieces, target, banned) && ratio > 0.6 && ratio < 1.6
                    && markerNumbers(best.text).every(number => markerNumbers(reviewed).includes(number))) best.text = reviewed;
            } catch (error) {
                if (error.name === 'AbortError') throw error;
            }
        }
        notes.push(...best.notes);
        const linked = cleanMarkers(best.text, job.footnotes ? best.footnotes : []);
        const shift = footnotes.length;
        footnotes.push(...linked.footnotes);
        done.push(lead + shiftMarkers(linked.text, shift) + tail);
    }
    const joined = done.join('');
    return { text: unseal(joined, pieces), notes, footnotes, leftover: findBanned(withoutSeals(joined), banned), nothing: false };
}

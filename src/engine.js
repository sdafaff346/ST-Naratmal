import { missingSeals, ownLines, seal, unseal, withoutSeals } from './seal.js';
import { detectLanguages, finerLanguage, isAlready, languageCode, looksUntranslated } from './language.js';
import { buildReview, buildTranslation } from './prompt.js';
import { matchHints, matchUserTerms } from './lexicon.js';
import { matchWords, missedWords } from './words.js';
import { findBanned } from './banned.js';
import { mergeLevels, parseScene } from './memory.js';
import { describeCard } from './cards.js';
import { STIFF_ENOUGH, stiffness } from './stiff.js';
import { cleanMarkers, markerNumbers, parseFootnotes, shiftMarkers } from './footnotes.js';

const CHUNK = 7000;
const lettersIn = text => /\p{L}/u.test(withoutSeals(text));

/** Sentences with the spaces after them. */
const sentences = text => text.match(/[\s\S]*?(?:[.!?…]["'”’*)\]]*\s+|[。！？]["'”’」』*）]*\s*)|[\s\S]+$/g) ?? [text];

/** Shorter passages are not cut inside a sentence. */
const ENDLESS = 1500;

/** Cuts text without sentence ends: behind a space or comma when there is one, never inside a ⟦n⟧ or a letter made of several signs. */
function hardCut(text, limit) {
    const parts = [];
    let rest = text;
    while (rest.length > limit) {
        let at = rest.slice(0, limit).match(/^[\s\S]*[\s,、，;；]/)?.[0].length ?? 0;
        if (at < limit / 2) at = limit;
        const open = rest.lastIndexOf('⟦', at - 1);
        const close = rest.indexOf('⟧', open);
        if (open >= 0 && close >= at && close - open < 9) at = open || close + 1;
        let whole = at;
        while (whole > 0 && /^[\uDC00-\uDFFF\p{M}\u200D]|^\p{Emoji_Modifier}/u.test(rest.slice(whole)) || rest[whole - 1] === '\u200D') whole--;
        at = whole || at;
        parts.push(rest.slice(0, at));
        rest = rest.slice(at);
    }
    return [...parts, rest];
}

/** Splits very long text at blank lines (or line breaks) so a reply is not cut off. A single long paragraph is cut between sentences, and a sentence without an end where it has to be. */
export function splitText(text, limit = CHUNK) {
    if (text.length <= limit) return [text];
    const parts = [];
    let current = '';
    for (const piece of text.split(/(\n\s*\n|\n)/).flatMap(item => item.length > limit ? sentences(item) : [item])
        .flatMap(item => item.length > Math.max(limit, ENDLESS) ? hardCut(item, limit) : [item])) {
        if (current && current.length + piece.length > limit) {
            parts.push(current);
            current = '';
        }
        current += piece;
    }
    if (current) parts.push(current);
    return parts;
}

const CUT = '답이 계속 중간에 끊겨요. 모델이 생각하는 데 길이를 다 쓴 것 같아요. 나랏말 설정의 ‘세부’에서 응답 길이를 늘리거나, 프리셋의 추론 강도를 낮춰 주세요.';

/** cut: the answer stopped before its closing tag. */
export function parseReply(reply) {
    const clean = String(reply ?? '').replace(/<(think|thinking|thought|reasoning)\b[\s\S]*?<\/\1\s*>/gi, '')
        // Some servers cut off the opening tag, so the thoughts begin the reply.
        .replace(/^(?:(?!<translation>)[\s\S])*<\/(?:think|thinking|thought|reasoning)\s*>/i, '').trim();
    // Still thinking when the room ran out.
    if (!clean || (/^<(?:think|thinking|thought|reasoning)\b/i.test(clean) && !/<translation>/i.test(clean))) return { text: '', notes: [], footnotes: [], scene: [], cut: true };
    const scene = parseScene(clean.match(/<scene>([\s\S]*?)<\/scene>/i)?.[1]);
    const notesText = clean.match(/<notes>([\s\S]*?)(?:<\/notes>|(?=<tries>|<translation>))/i)?.[1] ?? '';
    const notes = notesText.split('\n').map(line => line.replace(/^[-*\d.\s]+(?=\S)/, match => /\d/.test(match) && !/[.]/.test(match) ? match : '').split('||').map(part => part.trim()))
        .filter(parts => parts.length >= 2 && parts[0] && parts[1])
        .slice(0, 8).map(([source, meaning, used = '']) => ({ source, meaning, used }));
    const footnotes = parseFootnotes(clean.match(/<footnotes>([\s\S]*?)(?:<\/footnotes>|$)/i)?.[1]);
    // The last one counts: some models write a draft first.
    const start = [...clean.matchAll(/<translation>/gi)].at(-1)?.index ?? -1;
    if (start >= 0) {
        const body = clean.slice(start + '<translation>'.length);
        const end = [...body.matchAll(/<\/translation>/gi)].at(-1)?.index ?? -1;
        return end < 0 ? { text: body.replace(/<\/?[a-z]*$/i, '').trim(), notes, footnotes: [], scene, cut: true } : { text: body.slice(0, end).trim(), notes, footnotes, scene, cut: false };
    }
    if (['scene', 'notes', 'tries'].some(tag => new RegExp(`<${tag}>`, 'i').test(clean) && !new RegExp(`</${tag}>`, 'i').test(clean))) return { text: '', notes, footnotes: [], scene, cut: true };
    return { text: clean.replace(/<(scene|notes|tries|footnotes)>[\s\S]*?(?:<\/\1>|$)/gi, '').replace(/<\/translation>/i, '').trim(), notes, footnotes, scene, cut: false, bare: true };
}

const countLines = value => value.split('\n').filter(line => line.trim()).length;
const ENDED = /[.!?…~)\]"'”’」』*。！？♡♥⟧]$/;

/** Only the closing tag is missing: every line is there and the last one is finished. */
const onlyTagMissing = (text, source) => countLines(text) >= countLines(source) && ENDED.test(text) && text.length > source.length * .3;

/** A phrase or a line that the model repeats although the source does not. */
export function loops(text, source) {
    const again = /(.{12,80}?)\1{4,}/s;
    if (again.test(text) && !again.test(source)) return true;
    const most = value => {
        const seen = new Map();
        for (const line of value.split('\n').map(item => item.trim())) if (line.length >= 15) seen.set(line, (seen.get(line) ?? 0) + 1);
        return Math.max(0, ...seen.values());
    };
    return most(text) >= most(source) + 3;
}

const SORRY = /죄송|미안|유감|sorry|apologi[sz]e|can['’]?t|cannot|unable|申し訳|抱歉|对不起|對不起/i;
const REFUSAL = /(?:번역|도움|도와|처리|제공|응답|답변|요청)[^.\n]{0,24}(?:수 없|수가 없|어렵|불가)|(?:can['’]?t|cannot|unable to|won['’]?t) (?:assist|help|translate|comply|provide|fulfill|continue)|(?:翻訳|お手伝い|お応え)[^。\n]{0,20}(?:できません|できかねます)|(?:无法|無法|不能)[^。\n]{0,12}(?:翻译|翻譯|协助|協助|提供)/i;

/** An apology instead of a translation: no tags around it, it opens with being sorry, and nobody in the source is. */
export const refused = ({ text, bare }, source) => Boolean(bare) && text.length < 600 && SORRY.test(text.slice(0, 40)) && REFUSAL.test(text) && !SORRY.test(source);

/** Whole lines of the source that came back as they were. Short ones may be names or quotes that belong there. */
export function untouchedLines(text, source, target) {
    const lines = new Set(text.split('\n').map(line => line.trim()));
    return source.split('\n').map(line => line.trim()).filter(line => (withoutSeals(line).match(/\p{L}/gu) ?? []).length >= 40 && lines.has(line) && !isAlready(withoutSeals(line), target));
}

/** Small numbers are often better as words ("three days"), so only longer ones are compared. */
const numbersIn = text => withoutSeals(text).replace(/(\d),(?=\d{3})/g, '$1').match(/\d{2,}/g) ?? [];

/** Something is lost or broken: worse than any number of unwanted words. */
const BROKEN = 1000;
const cost = fault => fault ? fault.slips ?? BROKEN : 0;

/** Returns what is wrong, or null. slips: how many unwanted words, when that is all. */
function problem(text, source, pieces, { target, banned, book, game, spoken, wanted }) {
    if (!text) return { why: 'the translation was empty', hard: true, message: '번역이 비어 있어요.' };
    if (looksUntranslated(withoutSeals(text), target)) return { why: 'the output was not in the target language', hard: true, message: '모델이 번역하지 않거나 거절했어요.' };
    const length = withoutSeals(source).trim().length;
    if (length > 400 && withoutSeals(text).trim().length < length * 0.15) return { why: 'most of the source was left out', hard: true, message: '번역에서 내용이 많이 빠졌어요.' };
    const expected = missingSeals(source, pieces);
    const lost = missingSeals(text, pieces).filter(index => !expected.includes(index));
    if (lost.length) return { why: `these markers were missing: ${lost.map(index => `⟦${index}⟧`).join(' ')}` };
    if (countLines(source) >= 4 && countLines(text) < countLines(source) * 0.6) return { why: 'paragraphs or lines were merged or left out' };
    if (loops(text, source)) return { why: 'the output repeated itself in a loop' };
    if (untouchedLines(text, source, target).length) return { why: 'some lines were copied from the source without being translated' };
    if (game) {
        const kept = new Set(numbersIn(text));
        const gone = [...new Set(numbersIn(source))].filter(value => !kept.has(value));
        if (gone.length) return { why: `these numbers were changed or lost: ${gone.slice(0, 10).join(', ')}` };
    }
    const words = findBanned(withoutSeals(text), banned);
    const missed = missedWords(withoutSeals(text), book);
    const stiff = spoken ? stiffness(withoutSeals(text), wanted) : [];
    const why = [words.length && `it used forbidden words: ${words.join(', ')}`, missed.length && `it did not use the fixed wording from the word book: ${missed.join(', ')}`, stiff.length && `it reads like a translation, not like a Korean writer: too many ${stiff.join(', ')}. Leave the pronouns out or use names, and build the sentences anew`].filter(Boolean).join('; ');
    return why ? { why, slips: words.length + missed.length + (stiff.length ? STIFF_ENOUGH : 0) } : null;
}

/**
 * Translates one message.
 * @param {object} job see buildTranslation, plus skipTags, keep (see keptRanges), dictionaries, words, reverse and review
 * @param {(messages: object[], options?: {longer?: boolean}) => Promise<string>} request
 */
export async function translate(job, request, onStep = () => {}) {
    const { text: sealed, pieces } = seal(job.source, job.skipTags, job.keep);
    if (!lettersIn(sealed)) return { text: job.source, notes: [], footnotes: [], scene: [], leftover: [], missed: [], nothing: true };
    const target = languageCode(job.target);
    // A forbidden word inside a fixed translation from the word book would reject every attempt; the word book wins there.
    const fixed = matchWords(job.source, job.words ?? [], job.reverse).map(word => word.meaning);
    const banned = (job.banned ?? []).filter(word => !fixed.some(meaning => findBanned(meaning, [word]).length));
    const passes = job.review ? 2 : 1;
    const parts = splitText(sealed);
    const done = [];
    const notes = [];
    const footnotes = [];
    const missed = new Set();
    let scene = [];
    let halved = 0;

    for (let index = 0; index < parts.length; index++) {
        const raw = parts[index];
        if (!lettersIn(raw)) {
            done.push(raw);
            continue;
        }
        const lead = raw.match(/^\s*/)[0];
        const tail = raw.match(/\s*$/)[0];
        const source = raw.trim();
        const plain = withoutSeals(source);
        const languages = detectLanguages(plain);
        const words = matchWords(plain, job.words ?? [], job.reverse);
        const inBook = new Set(words.flatMap(word => word.names.map(name => name.toLowerCase())));
        const part = {
            ...job,
            // A passage that had to be halved is short of room: only the translation itself is asked for.
            notes: job.notes && !halved,
            scene: job.scene && !halved,
            levels: mergeLevels(job.levels ?? [], scene),
            source,
            // It speaks about the whole text, so a mere part of it goes without.
            previous: parts.length === 1 ? job.previous : '',
            languages,
            words,
            terms: matchUserTerms(plain, job.dictionaries ?? []).filter(([term]) => !inBook.has(term.toLowerCase())),
            hints: matchHints(plain, [...languages, ...finerLanguage(plain)]).filter(([term]) => !inBook.has(term.toLowerCase())),
            context: index ? `${job.context ?? ''}\n[just before this passage]\n${parts[index - 1].slice(-600)}\n=> ${done[index - 1].slice(-600)}` : job.context,
        };
        onStep({ step: 'translate', index, total: parts.length, passes });
        const rules = { target, banned, book: words, game: job.profile?.type === 'rpg', spoken: target === 'ko' && !job.own, wanted: [...Object.values(job.instructions ?? {}), ...(part.cards ?? []).map(describeCard), ...words.map(word => word.meaning)].join('\n') };
        let best = null;
        let bestCost = Infinity;
        let failure = null;
        /** A cut-off answer is asked for once more with room to finish. */
        const ask = async messages => {
            const first = parseReply(await request(messages));
            if (!first.cut || onlyTagMissing(first.text, source)) return first;
            onStep({ step: 'longer', index, total: parts.length, passes });
            const second = parseReply(await request(messages, { longer: true }).catch(error => {
                // Some models refuse a longer allowance; halving the passage still works for them.
                if (error.request) return first.text ? '<translation>' : '';
                throw error;
            }));
            if (!second.cut || onlyTagMissing(second.text, source)) return second;
            throw Object.assign(new Error(first.text || second.text ? CUT : '모델이 빈 답을 보냈어요. 모델이 거절했거나 생각하는 데 길이를 다 쓴 것 같아요.'), { cut: true });
        };
        let cut = null;
        for (let attempt = 0; attempt < 2; attempt++) {
            let reply;
            try {
                reply = await ask(buildTranslation({ ...part, correction: failure?.why }));
            } catch (error) {
                // A failed retry must not throw away a usable first attempt.
                if (best && error.name !== 'AbortError') break;
                if (error.cut) {
                    cut = error;
                    break;
                }
                if (error.name === 'AbortError' || error.request || attempt) throw error;
                failure = { why: 'the reply was empty or malformed' };
                continue;
            }
            failure = refused(reply, source) ? { why: 'the reply was not a translation', hard: true, message: '모델이 번역을 거절했어요.' } : problem(reply.text, source, pieces, rules);
            if (!failure?.hard && cost(failure) <= bestCost) {
                best = reply;
                bestCost = cost(failure);
            }
            if (!failure) break;
        }
        if (cut && !best) {
            const halves = splitText(raw, Math.ceil(raw.length * .6));
            if (halved >= 6 || halves.length < 2) throw cut;
            halved++;
            parts.splice(index, 1, ...halves);
            index--;
            continue;
        }
        if (!best) throw new Error(failure?.message ?? '번역하지 못했어요.');

        if (job.review) {
            onStep({ step: 'review', index, total: parts.length, passes });
            try {
                const { text: edited, cut: short } = parseReply(await request(buildReview(part, best.text)));
                const ratio = edited.length / Math.max(1, best.text.length);
                // Verified edit: anything suspicious rolls back to the draft.
                const wrong = problem(edited, source, pieces, rules);
                if (!(short && !onlyTagMissing(edited, source)) && (!wrong || wrong.slips <= bestCost) && ratio > 0.6 && ratio < 1.6
                    && markerNumbers(best.text).every(number => markerNumbers(edited).includes(number))) best.text = edited;
            } catch (error) {
                if (error.name === 'AbortError') throw error;
            }
        }
        for (const word of missedWords(withoutSeals(best.text), words)) missed.add(word);
        notes.push(...best.notes);
        scene = [...scene.filter(old => !best.scene.some(item => item.pair.toLowerCase() === old.pair.toLowerCase())), ...best.scene];
        const linked = cleanMarkers(best.text, job.footnotes ? best.footnotes : []);
        const shift = footnotes.length;
        footnotes.push(...linked.footnotes);
        done.push(lead + shiftMarkers(linked.text, shift) + tail);
    }
    const joined = ownLines(done.join(''), sealed);
    return { text: unseal(joined, pieces), notes, footnotes, scene, leftover: findBanned(withoutSeals(joined), banned), missed: [...missed], nothing: false };
}

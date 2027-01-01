import { KEY, characterScope, chatScope, ctx, languages, resolveScopes, saveChatScope, saveSettings, settings, speakersOf } from './store.js';
import { hash } from './hash.js';
import { basis, staleReasons } from './stale.js';
import { align, join, mix, outsideFences } from './pairs.js';
import { request, spareProfile } from './request.js';
import { translate } from './engine.js';
import { cleanMarkers, renderFootnotes, shiftMarkers, stripMarkers } from './footnotes.js';
import { pickCards } from './cards.js';
import { addFixes, corrections, mergeLevels, rewrittenLines } from './memory.js';
import { parseBanned } from './banned.js';
import { isAlready, languageCode } from './language.js';
import { seal, withoutSeals } from './seal.js';
import { keptRanges, panelsFor } from './panels.js';
import { showStatus } from './status.js';

let onChanged = () => {};
export const whenChanged = action => { onChanged = action; };

/** message object -> { controller } */
const jobs = new Map();

/** The stored translation, only while it still belongs to the message text. */
export function recordOf(message) {
    const record = message?.extra?.[KEY];
    return record && record.hash === hash(message.mes) ? record : null;
}

/** What a translator would get to see of a text: no code, no tags, nothing inside the tags the user wants left alone. */
export const bare = text => withoutSeals(seal(text, settings().skipTags.split(',')).text);

/** The same message after SillyTavern read the chat file again; every message is a new object then. */
function heirOf(message, chat) {
    const list = ctx().chat;
    if (list.includes(message)) return message;
    if (ctx().getCurrentChatId() !== chat) return null;
    return list.find(item => item.mes === message.mes && item.send_date === message.send_date && item.name === message.name) ?? null;
}

export const isBusy = message => jobs.has(message);
export const cancel = message => jobs.get(message)?.controller.abort();
export function cancelAll() {
    stopBulk();
    for (const { controller } of jobs.values()) controller.abort();
}

function displayText(record) {
    const plain = Boolean(ctx().powerUserSettings?.encode_tags);
    return record.direction === 'out' ? record.text : renderFootnotes(record.text, record.footnotes, settings().footnotes === 'off' ? 'off' : settings().footnoteMode, plain);
}

function syncSwipe(message) {
    const info = message.swipe_info?.[message.swipe_id];
    if (info) info.extra = structuredClone(message.extra);
}

/** Puts the right text on a message without drawing it. */
export function prepare(message) {
    const record = recordOf(message);
    if (record && record.view !== 'original') message.extra.display_text = displayText(record);
    else if (message.extra) delete message.extra.display_text;
    syncSwipe(message);
}

export function show(message) {
    const context = ctx();
    const id = context.chat.indexOf(message);
    if (id < 0) return;
    prepare(message);
    const element = document.querySelector(`#chat .mes[mesid="${id}"]`);
    onChanged(message);
    if (!element) return;
    markButtons(element, message);
    if (element.querySelector('.edit_textarea')) return;
    context.updateMessageBlock(id, message);
    // Tavern Helper turns code blocks with a page in them into that page, and has to be told that they are new. They may
    // come from a display regex, so the drawn message is looked at. Its own refresh function would draw the original text.
    if ([...element.querySelectorAll('.mes_text pre')].some(({ textContent }) => /html>|<head>|<body/i.test(textContent))) context.eventSource.emit('TH_REQUEST_RENDER_MESSAGE', id);
}

export function markButtons(element, message) {
    const button = element.querySelector('.nrt-hat');
    if (!button) return;
    const record = recordOf(message);
    button.classList.toggle('nrt-on', Boolean(record && record.view !== 'original'));
    button.title = record ? '번역 펼치기' : '나랏말로 번역';
    button.setAttribute('aria-label', button.title);
    button.hidden = Boolean(message.is_system);
    const view = element.querySelector('.nrt-view');
    const original = record?.view === 'original';
    const own = record?.direction === 'out';
    view.title = original ? (own ? '내가 쓴 글 보기' : '번역 보기') : (own ? '보낸 글 보기' : '원문 보기');
    view.setAttribute('aria-label', view.title);
    view.classList.toggle('nrt-on', Boolean(original));
    for (const extra of element.querySelectorAll('.nrt-extra')) extra.hidden = !record || Boolean(message.is_system) || (own && extra.matches('.nrt-another, .nrt-word'));
}

function drop(message) {
    delete message.extra[KEY];
    delete message.extra.display_text;
}

function earlier(message, count) {
    const { chat } = ctx();
    const clean = text => withoutSeals(seal(text).text).replace(/\s+/g, ' ').trim().slice(-1200);
    const at = chat.indexOf(message);
    return chat.slice(0, at < 0 ? chat.length : at).filter(item => !item.is_system && item.mes).slice(-count || chat.length).slice(0, count).map(item => {
        const record = recordOf(item);
        const lines = [`${item.name}: ${clean(item.mes)}`];
        // A little is enough for names and levels; a long stiff translation would be imitated.
        if (record) lines.push(`=> ${clean(stripMarkers(record.text)).slice(-500)}`);
        return lines.join('\n');
    }).join('\n\n');
}

export const KEEP = 3;
const version = ({ text, footnotes, notes, scene, style, manual, taught, book, voices }) => ({ text, footnotes, notes, scene, style, manual, taught, book, voices });

/** Earlier translations of the same text, newest first. */
export function pastOf(record, next) {
    if (record?.direction !== 'in') return [];
    return [...(record.text === next ? [] : [version(record)]), ...(record.past ?? []).filter(item => item.text !== next)].slice(0, KEEP);
}

/** Translations of the AI's messages, newest first. */
const incoming = messages => messages.map(recordOf).filter(record => record?.direction === 'in').reverse();

/** Speech levels the chat has settled on before this message. */
export function levelsBefore(message) {
    const { chat } = ctx();
    const at = chat.indexOf(message);
    return mergeLevels(...incoming(chat.slice(0, at < 0 ? chat.length : at)).slice(0, 30).map(record => record.scene ?? []).reverse());
}

export async function forgetLevels() {
    for (const record of incoming(ctx().chat)) for (const item of [record, ...record.past ?? []]) delete item.scene;
    for (const message of ctx().chat) if (recordOf(message)) syncSwipe(message);
    await ctx().saveChat();
}

function makeJob(message, source, target, outgoing, style, wish = '') {
    const options = settings();
    const scopes = resolveScopes(message);
    const context = earlier(message, options.contextCount);
    // English has no speech levels to keep apart.
    const scene = options.scene && !outgoing && languageCode(target) !== 'en';
    const cards = pickCards(scopes.cards, { source, context, speaker: message.name, single: scopes.bot.type === 'single' });
    const now = recordOf(message);
    return {
        source,
        target,
        wish,
        previous: wish && now?.direction === 'in' ? bare(stripMarkers(now.text)) : '',
        context,
        cards,
        speaker: message.name,
        user: ctx().name1,
        profile: scopes.bot,
        // The user's own words keep the strength they were written with.
        style: outgoing ? 'natural' : style ?? options.style,
        footnotes: outgoing || options.footnotes === 'off' ? '' : options.footnotes,
        notes: options.notes && !outgoing,
        scene,
        levels: scene ? levelsBefore(message) : [],
        corrections: options.learn && !outgoing ? [...corrections(incoming(ctx().chat)), ...scopes.fixes.slice(-8).reverse().map(({ before, after }) => [before, after])].slice(0, 8) : [],
        review: options.review && !outgoing,
        skipTags: options.skipTags.split(','),
        keep: outgoing ? [] : keptRanges(source, panelsFor(message), languageCode(target), options.skipTags.split(',')),
        instructions: outgoing ? scopes.outInstructions : scopes.instructions,
        dictionaries: outgoing ? [] : scopes.dictionaries,
        words: scopes.words,
        reverse: outgoing,
        own: outgoing,
        banned: outgoing ? [] : parseBanned(scopes.banned),
    };
}

/** Translates one job. When the usual model refuses or fails, the spare one is tried; a model picked by hand stands alone. */
async function run(job, signal, status, profile) {
    const spare = profile === undefined ? spareProfile() : null;
    const once = (model, patient) => translate(job, (messages, options) => request(messages, signal, model, { ...options, patient, onWait: seconds => status?.wait(seconds) }), step => status?.step(step));
    try {
        return await once(profile, spare === null);
    } catch (error) {
        if (error.name === 'AbortError' || spare === null) throw error;
        status?.step({ step: 'spare', index: 0, total: 1 });
        try {
            return { ...await once(spare, true), spare: true };
        } catch (second) {
            if (second.name === 'AbortError') throw second;
            const { request, busy, slow, blocked } = second;
            throw Object.assign(new Error(`${error.message} 예비 모델도 실패했어요: ${second.message}`), { request, busy, slow, blocked, brief: `${error.brief ?? error.message} 예비 모델도 실패했어요.` });
        }
    }
}

/** message object -> why its last try failed. */
const failures = new WeakMap();
export const failed = () => ctx().chat.filter(message => failures.has(message)).map(message => ({ id: ctx().chat.indexOf(message), why: failures.get(message).brief ?? failures.get(message).message }));

/** Tells the list that is being worked through about pauses, too: the message itself may be far off the screen. */
function statusFor(message, stop, onWait) {
    const status = showStatus(message, stop);
    return { ...status, wait: seconds => { status.wait(seconds); onWait?.(seconds); } };
}

/** One translation of a reply, with what it was made from. Nothing is stored here. */
const attempt = async (job, ...how) => ({ ...await run(job, ...how), ...basis(job) });

/**
 * Runs one job on a message. Returns 'done', 'skipped' or 'failed'.
 * @param {{force?: boolean, style?: string, quiet?: boolean, typed?: string, wish?: string}} options wish: what the user asks for this once. typed: what the user's own message should say from now on
 */
export async function translateMessage(message, { force = false, style, quiet = false, typed, wish = '', onWait } = {}) {
    const old = recordOf(message);
    if (!message?.mes?.trim() || message.is_system || (old && !force)) return 'skipped';
    const outgoing = old?.direction === 'out';
    const target = outgoing ? languages().model : languages().target;
    const source = outgoing ? typed ?? old.text : message.mes;
    if (!force && isAlready(bare(source), languageCode(target))) return 'skipped';

    jobs.get(message)?.controller.abort();
    const mine = { controller: new AbortController() };
    jobs.set(message, mine);
    const key = message;
    const start = { chat: ctx().getCurrentChatId(), swipe: message.swipe_id, mes: message.mes };
    const status = statusFor(message, () => mine.controller.abort(), onWait);
    failures.delete(message);
    try {
        const result = await attempt(makeJob(message, source, target, outgoing, style, wish), mine.controller.signal, status);
        // A newer request for the same message owns the result now.
        if (jobs.get(message) !== mine) return 'skipped';
        if (result.nothing) {
            status.close();
            if (!quiet) toastr.info('코드나 그림만 있어서 번역할 글이 없어요.', '나랏말');
            return 'skipped';
        }
        message = heirOf(key, start.chat);
        if (ctx().getCurrentChatId() !== start.chat || !message || (outgoing && message.mes !== start.mes)) {
            status.close();
            return 'skipped';
        }

        if (outgoing) {
            message.mes = stripMarkers(result.text);
            if (message.swipes) message.swipes[message.swipe_id ?? 0] = message.mes;
            message.extra[KEY] = { ...old, text: source, hash: hash(message.mes) };
        } else {
            const record = { direction: 'in', hash: hash(start.mes), text: result.text, footnotes: result.footnotes, notes: result.notes, scene: result.scene, leftover: result.leftover, book: result.book, voices: result.voices, style: style ?? settings().style, view: 'translated' };
            if (message.mes !== start.mes || message.swipe_id !== start.swipe) {
                // Swiped away while waiting: keep the result with the swipe it belongs to.
                status.close();
                const info = message.swipe_info?.[start.swipe];
                if (info && message.swipes?.[start.swipe] === start.mes) {
                    const before = info.extra?.[KEY];
                    info.extra = { ...info.extra, [KEY]: { ...record, past: before?.hash === record.hash ? pastOf(before, record.text) : [] } };
                }
                await ctx().saveChat();
                // Edited while waiting: the new text still needs its translation.
                if (message.swipe_id === start.swipe && jobs.get(key) === mine) return await translateMessage(message, { style, quiet, wish });
                return 'skipped';
            }
            message.extra = message.extra ?? {};
            message.extra[KEY] = { ...record, past: pastOf(recordOf(message), record.text) };
        }
        show(message);
        status.done(result.leftover, result.missed, result.spare);
        await ctx().saveChat();
        return 'done';
    } catch (error) {
        if (jobs.get(key) !== mine) return 'skipped';
        if (error.name === 'AbortError') {
            status.close();
            return 'skipped';
        }
        console.error('[나랏말]', error);
        failures.set(message, error);
        status.fail(error.message, () => translateMessage(message, { force: true, style, typed, wish }));
        return 'failed';
    } finally {
        if (jobs.get(key) === mine) jobs.delete(key);
        else status.close();
    }
}

/** An older message of the user, turned into the language the AI reads. Returns like translateMessage. */
export async function translateOwn(message, { quiet = false, onWait } = {}) {
    const source = message?.mes;
    if (!source?.trim() || message.is_system || recordOf(message)) return 'skipped';
    jobs.get(message)?.controller.abort();
    const mine = { controller: new AbortController() };
    jobs.set(message, mine);
    const key = message;
    const chat = ctx().getCurrentChatId();
    const status = statusFor(message, () => mine.controller.abort(), onWait);
    failures.delete(message);
    try {
        const result = await run(makeJob(message, source, languages().model, true), mine.controller.signal, status);
        if (jobs.get(message) !== mine) return 'skipped';
        message = heirOf(key, chat);
        if (result.nothing || ctx().getCurrentChatId() !== chat || message?.mes !== source) {
            status.close();
            if (result.nothing && !quiet) toastr.info('코드나 그림만 있어서 번역할 글이 없어요.', '나랏말');
            return 'skipped';
        }
        message.mes = stripMarkers(result.text);
        if (message.swipes) message.swipes[message.swipe_id ?? 0] = message.mes;
        const saved = keepTyped(message, source);
        show(message);
        status.done(result.leftover, result.missed, result.spare);
        await saved;
        return 'done';
    } catch (error) {
        if (jobs.get(key) !== mine) return 'skipped';
        if (error.name === 'AbortError') {
            status.close();
            return 'skipped';
        }
        console.error('[나랏말]', error);
        failures.set(message, error);
        status.fail(error.message, () => translateOwn(message));
        return 'failed';
    } finally {
        if (jobs.get(key) === mine) jobs.delete(key);
        else status.close();
    }
}

/** Translates text the user wrote, with the voice notes, word book and earlier exchange of this chat. */
export async function translateText(message, source, signal) {
    const result = await run(makeJob(message, source, languages().model, true), signal);
    if (result.missed.length) toastr.info(`사전과 다르게 옮긴 낱말이 있어요: ${result.missed.join(', ')}`, '나랏말', { escapeHtml: true });
    return result;
}

/** The model reads the translation, the screen shows what was typed. */
export function keepTyped(message, source) {
    message.extra = message.extra ?? {};
    message.extra[KEY] = { direction: 'out', hash: hash(message.mes), text: source, view: 'translated' };
    message.extra.display_text = source;
    return ctx().saveChat();
}

/** Korean typed by the user: the model gets the translation, the screen keeps what was typed. */
export async function translateOutgoing(message) {
    const { model } = languages();
    const source = message.mes;
    if (!source?.trim() || message.is_system || recordOf(message) || isAlready(bare(source), languageCode(model))) return;
    const controller = new AbortController();
    const waiting = toastr.info('내 글을 옮기는 중이에요. 누르면 원문 그대로 보내요.', '나랏말', { timeOut: 0, extendedTimeOut: 0, onclick: () => controller.abort() });
    jobs.set(message, { controller });
    try {
        const result = await translateText(message, source, controller.signal);
        if (result.nothing || message.mes !== source) return;
        message.mes = stripMarkers(result.text);
        await keepTyped(message, source);
    } catch (error) {
        if (error.name !== 'AbortError') toastr.warning(`원문 그대로 보냈어요. ${error.message}`, '내 글 번역 실패', { escapeHtml: true });
    } finally {
        jobs.delete(message);
        toastr.clear(waiting);
    }
}

export async function toggle(message) {
    const record = recordOf(message);
    if (!record) return direction(message) === 'out' ? translateOwn(message) : translateMessage(message, { force: true });
    record.view = record.view === 'original' ? 'translated' : 'original';
    show(message);
    await ctx().saveChat();
}

export async function saveEdit(message, text) {
    const record = recordOf(message);
    if (!record) return;
    const lines = settings().learn ? rewrittenLines(stripMarkers(record.text), stripMarkers(text)) : [];
    record.past = pastOf(record, text);
    // A marker the user deleted takes its note along.
    Object.assign(record, cleanMarkers(text, (record.footnotes ?? []).map((note, index) => ({ number: index + 1, text: note }))), { manual: true });
    if (lines.length) {
        // Kept with the character, so every chat with them learns it.
        const [speaker, ...others] = speakersOf(message);
        const own = speaker && !others.length;
        addFixes((own ? characterScope(speaker.avatar, true) : chatScope(true)).fixes, lines);
        if (own) saveSettings();
        else await saveChatScope();
        record.taught = true;
    }
    // The user may have changed who speaks how; the rewritten lines say it better.
    delete record.scene;
    record.leftover = [];
    record.view = 'translated';
    show(message);
    await ctx().saveChat();
}

/** Another translation of the same reply to put beside the current one. Nothing changes until the user picks. */
export function another(message, { style, profile, wish }, signal) {
    const { target } = languages();
    return attempt(makeJob(message, message.mes, target, false, style, wish), signal, null, profile).then(result => ({ ...version(result), style }));
}

/**
 * Translates one paragraph of a message again and puts it in its place.
 * @returns {Promise<'done'|'nothing'|'moved'>} moved: the message or its translation changed meanwhile
 */
export async function retakePart(message, index, wish, signal) {
    const chat = ctx().getCurrentChatId();
    let record = recordOf(message);
    const before = record.text;
    const [source, now] = align(message.mes, before);
    const near = at => source.parts[at]?.trim() ? `${bare(source.parts[at]).trim()}\n=> ${bare(stripMarkers(now.parts[at])).trim()}` : '';
    const job = makeJob(message, source.parts[index], languages().target, false, record.style, wish);
    // A panel may reach over several paragraphs, so its words are looked for in the whole message.
    const text = message.mes.trim();
    const from = join({ parts: source.parts.slice(0, index), gaps: source.gaps }).length;
    const to = from + source.parts[index].length;
    const keep = keptRanges(text, panelsFor(message), languageCode(job.target), job.skipTags).filter(([start, end]) => start >= from && end <= to).map(range => range.map(at => at - from));
    Object.assign(job, {
        keep,
        previous: bare(stripMarkers(now.parts[index])).trim(),
        context: [job.context, '[the paragraphs around this one]', near(index - 1), near(index + 1)].filter(Boolean).join('\n\n'),
        levels: job.scene ? mergeLevels(job.levels, record.scene ?? []) : [],
        scene: false,
    });
    const result = await run(job, signal);
    if (result.nothing) return 'nothing';
    // The chat may have been drawn again meanwhile, with new objects for the same messages.
    message = ctx().getCurrentChatId() === chat ? heirOf(message, chat) : null;
    record = recordOf(message);
    if (record?.text !== before) return 'moved';
    const first = record.footnotes ?? [];
    const parts = [...now.parts];
    // One paragraph has to stay one, or it would lose its place beside the original.
    const flat = now.gaps.some(gap => !/\n\s*\n/.test(gap)) ? outsideFences(result.text, text => text.replace(/\s*\n\s*/g, ' ')) : outsideFences(result.text, text => text.replace(/\n\s*\n/g, '\n'));
    parts[index] = shiftMarkers(now.gaps.length ? flat : result.text, first.length);
    const made = cleanMarkers(join({ parts, gaps: now.gaps }), [...first, ...result.footnotes].map((text, at) => ({ number: at + 1, text })));
    const past = pastOf(record, made.text);
    const notes = [...record.notes ?? [], ...result.notes.filter(note => !record.notes?.some(old => old.source === note.source))];
    Object.assign(record, made, { past, notes, leftover: result.leftover, view: 'translated' });
    show(message);
    await ctx().saveChat();
    return 'done';
}

/** Puts a translation together from pieces of the current one and another one. @param {boolean[]} picks true: from the other */
export async function combine(message, other, picks) {
    const record = recordOf(message);
    if (!record || !picks.some(Boolean)) return;
    const made = picks.every(Boolean) ? { text: other.text, footnotes: other.footnotes ?? [] } : mix(record, other, picks);
    const base = picks.filter(Boolean).length * 2 >= picks.length ? other : record;
    const past = pastOf(record, made.text);
    Object.assign(record, version(base), made, { past, leftover: [], view: 'translated' });
    show(message);
    await ctx().saveChat();
}

/** Translations that no longer fit the word book or a voice note. Lines the user wrote by hand are left alone. */
export function outdated() {
    const found = new Map();
    const books = new Map();
    const skipTags = settings().skipTags.split(',');
    for (const message of ctx().chat) {
        const record = recordOf(message);
        if (record?.direction !== 'in' || record.manual) continue;
        const who = `${message.original_avatar ?? ''}|${message.name}|${message.is_user}`;
        if (!books.has(who)) books.set(who, resolveScopes(message));
        const { words, cards } = books.get(who);
        const reasons = staleReasons(record, { source: message.mes, words, cards, speaker: message.name, user: ctx().name1, skipTags });
        if (reasons.length) found.set(message, reasons);
    }
    return found;
}

/** Messages whose translation the user took away: swiping back to them must not translate them again. */
const unwanted = new Set();
const markOf = (message, text) => `${ctx().getCurrentChatId()}|${ctx().chat.indexOf(message)}|${text}`;
export const isUnwanted = message => unwanted.has(markOf(message, hash(message.mes)));

/** Takes the translation off one version of a message. The user's own message gets the typed words back. */
export function strip(message, extra, live) {
    const record = extra[KEY];
    // Only the user's own words were replaced when they were sent; what a character said is never touched.
    const typed = record?.direction === 'out' && message.is_user;
    if (live && typed && record.hash === hash(message.mes)) {
        message.mes = record.text;
        if (message.swipes) message.swipes[message.swipe_id ?? 0] = record.text;
    }
    if (record) unwanted.add(markOf(message, typed ? hash(record.text) : record.hash));
    delete extra[KEY];
    delete extra.display_text;
}

/** Messages that show a translation of ours now, newest first. */
export const translated = () => ctx().chat.filter(message => recordOf(message)).reverse();

/** What stands on the screen, without footnote numbers. */
export function shownText(message) {
    const record = recordOf(message);
    return record && record.view !== 'original' ? stripMarkers(record.text) : message.mes;
}

/**
 * Removes the translations of the given messages as they are on screen; other swipes keep theirs.
 * @param {object[]} gone filled with what restoreTranslations needs
 */
export async function removeTranslations(messages, gone = []) {
    let count = 0;
    for (const message of messages) {
        cancel(message);
        if (!ctx().chat.includes(message) || !recordOf(message)) continue;
        const kept = { message, record: message.extra[KEY], sent: message.mes };
        strip(message, message.extra, true);
        gone.push({ ...kept, left: message.mes });
        show(message);
        count++;
    }
    if (count) await ctx().saveChat();
    return count;
}

/** Puts removed translations back where the text is still the same. */
export async function restoreTranslations(gone) {
    let count = 0;
    for (const { message, record, sent, left } of gone) {
        if (!ctx().chat.includes(message) || message.mes !== left || recordOf(message)) continue;
        unwanted.delete(markOf(message, hash(left)));
        message.mes = sent;
        if (message.swipes) message.swipes[message.swipe_id ?? 0] = sent;
        message.extra = { ...message.extra, [KEY]: record };
        show(message);
        count++;
    }
    if (count) await ctx().saveChat();
    return count;
}

/** After an edit elsewhere: re-show a matching translation, or drop an outdated one. */
export function refresh(id, auto) {
    const message = ctx().chat[id];
    if (!message?.extra?.[KEY]) return;
    if (recordOf(message)) {
        show(message);
        return;
    }
    const { direction: way, text } = message.extra[KEY];
    drop(message);
    show(message);
    if (way !== 'out') {
        if (auto) translateMessage(message);
        return;
    }
    // The user changed what the AI reads. New words of their own are translated, otherwise the old ones can come back.
    if (settings().enabled && settings().autoOut && direction(message) === 'out') return void translateOwn(message);
    const now = message.mes;
    toastr.info('AI가 읽는 글을 고쳐서 이제 그 글이 보여요. 누르면 내가 쓴 말을 다시 보여 줘요.', '나랏말', { timeOut: 10000, onclick: async () => {
        if (!ctx().chat.includes(message) || message.mes !== now || recordOf(message)) return;
        const saved = keepTyped(message, text);
        show(message);
        await saved;
    } });
}

export function showAll() {
    for (const message of ctx().chat) if (recordOf(message)?.footnotes?.length) show(message);
}

/** What the user really typed in this chat, newest last. */
export function ownTurns() {
    return ctx().chat.filter(message => message.is_user && !message.is_system && message.mes?.trim()).map(message => {
        const record = recordOf(message);
        if (record) return record.direction === 'out' ? record.text : message.mes;
        // Another translator keeps what was typed as the shown text.
        return message.extra?.display_text || message.mes;
    });
}

let bulk = null;
export const bulkRunning = () => Boolean(bulk);
export function stopBulk() {
    if (!bulk) return;
    bulk.stopped = true;
    if (bulk.message) cancel(bulk.message);
}

/** message object -> { mes, pair, way }: the count is refreshed often, the text rarely changes. */
const checked = new WeakMap();

/** 'in': into the language the user reads. 'out': the user's own words into the language of the AI. '': nothing to do. */
function direction(message, { target, model } = languages()) {
    const pair = `${target}|${model}|${settings().skipTags}`;
    const known = checked.get(message);
    if (known && known.mes === message.mes && known.pair === pair) return known.way;
    const text = bare(message.mes);
    let way = isAlready(text, languageCode(target)) ? '' : 'in';
    if (!way && message.is_user && !isAlready(text, languageCode(model))) way = 'out';
    checked.set(message, { mes: message.mes, pair, way });
    return way;
}

/** @param {'char'|'user'|'all'} who */
export function untranslated(who = 'char') {
    const pair = languages();
    return ctx().chat.filter(message => {
        if (message.is_system || !message.mes?.trim() || (who !== 'all' && Boolean(message.is_user) !== (who === 'user')) || recordOf(message)) return false;
        // Another translator already sent this one and shows what the user typed.
        if (message.is_user && message.extra?.display_text) return false;
        return Boolean(direction(message, pair));
    });
}

/** @param {number} count only the newest ones, 0 for all */
export const translateAll = (who, onProgress, count = 0) => runList(untranslated(who).slice(-count || 0), (message, onWait) => (direction(message) === 'out' ? translateOwn : translateMessage)(message, { quiet: true, onWait }), onProgress);

/** Translates chosen messages again, each in the style it had. */
export const translateAgain = (messages, onProgress) => runList(messages, (message, onWait) => translateMessage(message, { force: true, quiet: true, style: recordOf(message)?.style, onWait }), onProgress);

async function runList(list, work, onProgress) {
    if (bulk) return null;
    const run = bulk = { stopped: false, message: null };
    const chat = ctx().getCurrentChatId();
    const total = { done: 0, failed: 0, all: list.length, stopped: '', wait: 0 };
    let dead = 0;
    let refusals = 0;
    // Those that failed before go last, so that they cannot keep the others from their turn.
    const queue = [...list.filter(message => !failures.has(message)), ...list.filter(message => failures.has(message))];
    try {
        for (const queued of queue) {
            if (run.stopped) total.stopped = 'user';
            else if (ctx().getCurrentChatId() !== chat) total.stopped = 'moved';
            if (total.stopped) break;
            // Deleted while the ones before it were being translated.
            const message = heirOf(queued, chat);
            // Someone is already at it: asking twice would only cost twice.
            if (!message || isBusy(message)) continue;
            run.message = message;
            onProgress(total);
            const result = await work(message, seconds => {
                total.wait = seconds;
                onProgress(total);
            });
            total.wait = 0;
            if (result === 'done') total.done++;
            if (result !== 'failed') {
                dead = refusals = 0;
                continue;
            }
            total.failed++;
            const { request, busy, slow, blocked } = failures.get(message) ?? {};
            // A text the model will not take says nothing about the next one; a dead connection does.
            if (request && !blocked) dead++;
            else refusals++;
            // One long text that a relay dropped may be bad luck; the next one still gets its turn.
            if ((busy && !slow) || dead >= 3) total.stopped = 'connection';
            else if (refusals >= 8) total.stopped = 'refusals';
            if (total.stopped) break;
        }
        if (run.stopped) total.stopped = 'user';
        return total;
    } finally {
        bulk = null;
    }
}

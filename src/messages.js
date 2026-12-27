import { KEY, ctx, languages, resolveScopes, settings } from './store.js';
import { request } from './request.js';
import { translate } from './engine.js';
import { renderFootnotes, stripMarkers } from './footnotes.js';
import { mergeCards, pickCards } from './cards.js';
import { corrections, mergeLevels } from './memory.js';
import { mergeWords } from './words.js';
import { parseBanned } from './banned.js';
import { isAlready, languageCode } from './language.js';
import { seal, withoutSeals } from './seal.js';
import { showStatus } from './status.js';

let onChanged = () => {};
export const whenChanged = action => { onChanged = action; };

/** message object -> { controller } */
const jobs = new Map();

export function hash(text) {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        a = Math.imul(a ^ code, 2654435761);
        b = Math.imul(b ^ code, 1597334677);
    }
    return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${text.length.toString(36)}`;
}

/** The stored translation, only while it still belongs to the message text. */
export function recordOf(message) {
    const record = message?.extra?.[KEY];
    return record && record.hash === hash(message.mes) ? record : null;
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
    onChanged();
    if (!element) return;
    markButtons(element, message);
    if (element.querySelector('.edit_textarea')) return;
    context.updateMessageBlock(id, message);
    // Tavern Helper draws HTML code blocks itself; ask it to draw this one message again.
    if (/(```|~~~)[\s\S]*<(body|html|!doctype)/i.test(message.mes)) {
        try {
            Promise.resolve(globalThis.TavernHelper?.refreshOneMessage?.(id)).catch(() => {});
        } catch { /* Tavern Helper is optional */ }
    }
}

export function markButtons(element, message) {
    const button = element.querySelector('.nrt-toggle');
    if (!button) return;
    const record = recordOf(message);
    const showing = Boolean(record && record.view !== 'original');
    button.classList.toggle('nrt-on', showing);
    button.title = !record ? '나랏말로 번역' : showing ? (record.direction === 'out' ? '보낸 글 보기' : '원문 보기') : (record.direction === 'out' ? '내가 쓴 글 보기' : '번역 보기');
    element.querySelectorAll('.nrt-needs').forEach(item => { item.hidden = !record; });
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
const version = ({ text, footnotes, notes, scene, style, manual }) => ({ text, footnotes, notes, scene, style, manual });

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

function makeJob(message, source, target, outgoing, style) {
    const options = settings();
    const scopes = resolveScopes(message);
    const context = earlier(message, options.contextCount);
    // English has no speech levels to keep apart.
    const scene = options.scene && !outgoing && languageCode(target) !== 'en';
    const cards = pickCards(mergeCards(scopes.characterCards, scopes.chatCards), { source, context, speaker: message.name, single: scopes.bot.type === 'single' });
    return {
        source,
        target,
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
        corrections: options.learn && !outgoing ? corrections(incoming(ctx().chat)) : [],
        review: options.review && !outgoing,
        skipTags: options.skipTags.split(','),
        instructions: outgoing ? scopes.outInstructions : scopes.instructions,
        dictionaries: outgoing ? [] : scopes.dictionaries,
        words: mergeWords(scopes.characterWords, scopes.chatWords),
        reverse: outgoing,
        own: outgoing,
        banned: outgoing ? [] : parseBanned(scopes.banned),
    };
}

/**
 * Runs one job on a message. Returns 'done', 'skipped' or 'failed'.
 * @param {{force?: boolean, style?: string, quiet?: boolean}} options
 */
export async function translateMessage(message, { force = false, style, quiet = false } = {}) {
    const old = recordOf(message);
    if (!message?.mes?.trim() || message.is_system || (old && !force)) return 'skipped';
    const outgoing = old?.direction === 'out';
    const target = outgoing ? languages().model : languages().target;
    const source = outgoing ? old.text : message.mes;
    if (!force && isAlready(withoutSeals(seal(source).text), languageCode(target))) return 'skipped';

    jobs.get(message)?.controller.abort();
    const mine = { controller: new AbortController() };
    jobs.set(message, mine);
    const start = { chat: ctx().getCurrentChatId(), swipe: message.swipe_id, mes: message.mes };
    const status = showStatus(message, () => mine.controller.abort());
    try {
        const result = await translate(makeJob(message, source, target, outgoing, style), (messages, options) => request(messages, mine.controller.signal, undefined, options), step => status.step(step));
        // A newer request for the same message owns the result now.
        if (jobs.get(message) !== mine) return 'skipped';
        if (result.nothing) {
            status.close();
            if (!quiet) toastr.info('코드나 그림만 있어서 번역할 글이 없어요.', '나랏말');
            return 'skipped';
        }
        if (ctx().getCurrentChatId() !== start.chat || !ctx().chat.includes(message) || (outgoing && message.mes !== start.mes)) {
            status.close();
            return 'skipped';
        }

        if (outgoing) {
            message.mes = stripMarkers(result.text);
            if (message.swipes) message.swipes[message.swipe_id ?? 0] = message.mes;
            message.extra[KEY] = { ...old, hash: hash(message.mes) };
        } else {
            const record = { direction: 'in', hash: hash(start.mes), text: result.text, footnotes: result.footnotes, notes: result.notes, scene: result.scene, leftover: result.leftover, style: style ?? settings().style, view: 'translated' };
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
                if (message.swipe_id === start.swipe && jobs.get(message) === mine) return await translateMessage(message, { style, quiet });
                return 'skipped';
            }
            message.extra = message.extra ?? {};
            message.extra[KEY] = { ...record, past: pastOf(recordOf(message), record.text) };
        }
        show(message);
        status.done(result.leftover, result.missed);
        await ctx().saveChat();
        return 'done';
    } catch (error) {
        if (jobs.get(message) !== mine) return 'skipped';
        if (error.name === 'AbortError') {
            status.close();
            return 'skipped';
        }
        console.error('[나랏말]', error);
        status.fail(error.message, () => translateMessage(message, { force: true, style }));
        return 'failed';
    } finally {
        if (jobs.get(message) === mine) jobs.delete(message);
        else status.close();
    }
}

/** An older message of the user, turned into the language the AI reads. Returns like translateMessage. */
export async function translateOwn(message, { quiet = false } = {}) {
    const source = message?.mes;
    if (!source?.trim() || message.is_system || recordOf(message)) return 'skipped';
    jobs.get(message)?.controller.abort();
    const mine = { controller: new AbortController() };
    jobs.set(message, mine);
    const chat = ctx().getCurrentChatId();
    const status = showStatus(message, () => mine.controller.abort());
    try {
        const result = await translate(makeJob(message, source, languages().model, true), (messages, options) => request(messages, mine.controller.signal, undefined, options), step => status.step(step));
        if (jobs.get(message) !== mine) return 'skipped';
        if (result.nothing || ctx().getCurrentChatId() !== chat || message.mes !== source) {
            status.close();
            if (result.nothing && !quiet) toastr.info('코드나 그림만 있어서 번역할 글이 없어요.', '나랏말');
            return 'skipped';
        }
        message.mes = stripMarkers(result.text);
        if (message.swipes) message.swipes[message.swipe_id ?? 0] = message.mes;
        const saved = keepTyped(message, source);
        show(message);
        status.done(result.leftover, result.missed);
        await saved;
        return 'done';
    } catch (error) {
        if (jobs.get(message) !== mine) return 'skipped';
        if (error.name === 'AbortError') {
            status.close();
            return 'skipped';
        }
        console.error('[나랏말]', error);
        status.fail(error.message, () => translateOwn(message));
        return 'failed';
    } finally {
        if (jobs.get(message) === mine) jobs.delete(message);
        else status.close();
    }
}

/** Translates text the user wrote, with the voice notes, word book and earlier exchange of this chat. */
export async function translateText(message, source, signal) {
    const result = await translate(makeJob(message, source, languages().model, true), (messages, options) => request(messages, signal, undefined, options));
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
    if (!source?.trim() || message.is_system || recordOf(message) || isAlready(withoutSeals(seal(source).text), languageCode(model))) return;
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
    record.past = pastOf(record, text);
    record.text = text;
    record.manual = true;
    // The user may have changed who speaks how; the rewritten lines say it better.
    delete record.scene;
    record.leftover = [];
    record.view = 'translated';
    show(message);
    await ctx().saveChat();
}

/** Swaps an earlier translation back in; the current one takes its place in the list. */
export async function restore(message, index) {
    const record = recordOf(message);
    const chosen = record?.past?.[index];
    if (!chosen) return;
    const past = pastOf(record, chosen.text);
    Object.assign(record, version(chosen), { past, leftover: [], view: 'translated' });
    show(message);
    await ctx().saveChat();
}

/** Texts whose translation the user took away: swiping back to them must not translate them again. */
const unwanted = new Set();
export const isUnwanted = message => unwanted.has(hash(message.mes));

/** Takes the translation off one version of a message. The user's own message gets the typed words back. */
export function strip(message, extra, live) {
    const record = extra[KEY];
    if (live && record?.direction === 'out' && record.hash === hash(message.mes)) {
        message.mes = record.text;
        if (message.swipes) message.swipes[message.swipe_id ?? 0] = record.text;
    }
    if (record) unwanted.add(record.direction === 'out' ? hash(record.text) : record.hash);
    delete extra[KEY];
    delete extra.display_text;
}

/** Messages that show a translation of ours now, newest first. */
export const translated = () => ctx().chat.filter(message => recordOf(message)).reverse();

/** Removes the translations of the given messages as they are on screen; other swipes keep theirs. */
export async function removeTranslations(messages) {
    let count = 0;
    for (const message of messages) {
        cancel(message);
        if (!ctx().chat.includes(message) || !recordOf(message)) continue;
        strip(message, message.extra, true);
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
    const outgoing = message.extra[KEY].direction === 'out';
    drop(message);
    show(message);
    if (auto && !outgoing) translateMessage(message);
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
    const pair = `${target}|${model}`;
    const known = checked.get(message);
    if (known && known.mes === message.mes && known.pair === pair) return known.way;
    const text = withoutSeals(seal(message.mes).text);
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

export async function translateAll(who, onProgress) {
    if (bulk) return null;
    const run = bulk = { stopped: false, message: null };
    const chat = ctx().getCurrentChatId();
    const list = untranslated(who);
    const total = { done: 0, failed: 0, all: list.length, stopped: false };
    let streak = 0;
    try {
        for (const message of list) {
            if (run.stopped || ctx().getCurrentChatId() !== chat) break;
            run.message = message;
            onProgress(total);
            const result = await (direction(message) === 'out' ? translateOwn : translateMessage)(message, { quiet: true });
            if (result === 'done') total.done++;
            if (result === 'failed') total.failed++;
            streak = result === 'failed' ? streak + 1 : 0;
            // A dead connection should not burn through the whole chat.
            if (streak >= 3) break;
        }
        total.stopped = run.stopped || streak >= 3;
        return total;
    } finally {
        bulk = null;
    }
}

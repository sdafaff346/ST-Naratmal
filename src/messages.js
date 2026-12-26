import { KEY, ctx, resolveScopes, settings } from './store.js';
import { request } from './request.js';
import { translate } from './engine.js';
import { renderFootnotes, stripMarkers } from './footnotes.js';
import { mergeCards, pickCards } from './cards.js';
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

function displayText(record) {
    const plain = Boolean(ctx().powerUserSettings?.encode_tags);
    return record.direction === 'out' ? record.text : renderFootnotes(record.text, record.footnotes, settings().footnoteMode, plain);
}

function syncSwipe(message) {
    const info = message.swipe_info?.[message.swipe_id];
    if (info) info.extra = structuredClone(message.extra);
}

export function show(message) {
    const context = ctx();
    const id = context.chat.indexOf(message);
    if (id < 0) return;
    const record = recordOf(message);
    if (record && record.view !== 'original') message.extra.display_text = displayText(record);
    else if (message.extra) delete message.extra.display_text;
    syncSwipe(message);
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
    return chat.slice(0, chat.indexOf(message)).filter(item => !item.is_system && item.mes).slice(-count || chat.length).slice(0, count).map(item => {
        const record = recordOf(item);
        const lines = [`${item.name}: ${clean(item.mes)}`];
        if (record) lines.push(`=> ${clean(stripMarkers(record.text))}`);
        return lines.join('\n');
    }).join('\n\n');
}

function makeJob(message, source, target, outgoing, freedom) {
    const options = settings();
    const scopes = resolveScopes(message);
    const context = earlier(message, options.contextCount);
    const cards = pickCards(mergeCards(scopes.characterCards, scopes.chatCards), { source, context, speaker: message.name, single: scopes.bot.type === 'single' });
    return {
        source,
        target,
        context,
        cards,
        speaker: message.name,
        profile: scopes.bot,
        freedom: freedom ?? options.freedom,
        footnotes: outgoing || options.footnotes === 'off' || options.footnoteMode === 'off' ? '' : options.footnotes,
        notes: options.notes && !outgoing,
        review: options.review && !outgoing,
        skipTags: options.skipTags.split(','),
        instructions: outgoing ? scopes.outInstructions : scopes.instructions,
        dictionaries: outgoing ? [] : scopes.dictionaries,
        banned: outgoing ? [] : parseBanned(scopes.banned),
    };
}

/**
 * Runs one job on a message. Returns 'done', 'skipped' or 'failed'.
 * @param {{force?: boolean, freedom?: number, quiet?: boolean}} options
 */
export async function translateMessage(message, { force = false, freedom, quiet = false } = {}) {
    const old = recordOf(message);
    if (!message?.mes?.trim() || message.is_system || (old && !force)) return 'skipped';
    const outgoing = old?.direction === 'out';
    const target = outgoing ? settings().model : settings().target;
    const source = outgoing ? old.text : message.mes;
    if (!force && isAlready(withoutSeals(seal(source).text), languageCode(target))) return 'skipped';

    jobs.get(message)?.controller.abort();
    const mine = { controller: new AbortController() };
    jobs.set(message, mine);
    const start = { chat: ctx().getCurrentChatId(), swipe: message.swipe_id, mes: message.mes };
    const status = showStatus(message, () => mine.controller.abort());
    try {
        const result = await translate(makeJob(message, source, target, outgoing, freedom), messages => request(messages, mine.controller.signal), step => status.step(step));
        // A newer request for the same message owns the result now.
        if (jobs.get(message) !== mine) return 'skipped';
        if (result.nothing) {
            status.close();
            if (!quiet) toastr.info('코드나 그림만 있어서 번역할 글이 없어요.', '나랏말');
            return 'skipped';
        }
        if (ctx().getCurrentChatId() !== start.chat || !ctx().chat.includes(message)) return 'skipped';

        if (outgoing) {
            if (message.mes !== start.mes) return 'skipped';
            message.mes = stripMarkers(result.text);
            if (message.swipes) message.swipes[message.swipe_id ?? 0] = message.mes;
            message.extra[KEY] = { ...old, hash: hash(message.mes) };
        } else {
            const record = { direction: 'in', hash: hash(start.mes), text: result.text, footnotes: result.footnotes, notes: result.notes, leftover: result.leftover, freedom: freedom ?? settings().freedom, view: 'translated' };
            if (message.mes !== start.mes || message.swipe_id !== start.swipe) {
                // Swiped away while waiting: keep the result with the swipe it belongs to.
                const info = message.swipe_info?.[start.swipe];
                if (info && message.swipes?.[start.swipe] === start.mes) info.extra = { ...info.extra, [KEY]: record };
                await ctx().saveChat();
                return 'skipped';
            }
            message.extra = message.extra ?? {};
            message.extra[KEY] = record;
        }
        show(message);
        status.done(result.leftover);
        await ctx().saveChat();
        return 'done';
    } catch (error) {
        if (jobs.get(message) !== mine) return 'skipped';
        if (error.name === 'AbortError') {
            status.close();
            return 'skipped';
        }
        console.error('[나랏말]', error);
        status.fail(error.message, () => translateMessage(message, { force: true, freedom }));
        return 'failed';
    } finally {
        if (jobs.get(message) === mine) jobs.delete(message);
        else status.close();
    }
}

/** Korean typed by the user: the model gets the translation, the screen keeps what was typed. */
export async function translateOutgoing(message) {
    const { model } = settings();
    const source = message.mes;
    if (!source?.trim() || message.is_system || recordOf(message) || isAlready(withoutSeals(seal(source).text), languageCode(model))) return;
    const controller = new AbortController();
    const waiting = toastr.info('내 글을 옮기는 중이에요. 누르면 원문 그대로 보내요.', '나랏말', { timeOut: 0, extendedTimeOut: 0, onclick: () => controller.abort() });
    jobs.set(message, { controller });
    try {
        const result = await translate(makeJob(message, source, model, true), messages => request(messages, controller.signal));
        if (result.nothing || message.mes !== source) return;
        message.extra = message.extra ?? {};
        message.mes = stripMarkers(result.text);
        message.extra[KEY] = { direction: 'out', hash: hash(message.mes), text: source, view: 'translated' };
        message.extra.display_text = source;
        await ctx().saveChat();
    } catch (error) {
        if (error.name !== 'AbortError') toastr.warning(`원문 그대로 보냈어요. ${error.message}`, '내 글 번역 실패', { escapeHtml: true });
    } finally {
        jobs.delete(message);
        toastr.clear(waiting);
    }
}

export async function toggle(message) {
    const record = recordOf(message);
    if (!record) return translateMessage(message, { force: true });
    record.view = record.view === 'original' ? 'translated' : 'original';
    show(message);
    await ctx().saveChat();
}

export async function saveEdit(message, text) {
    const record = recordOf(message);
    if (!record) return;
    record.text = text;
    record.manual = true;
    record.leftover = [];
    record.view = 'translated';
    show(message);
    await ctx().saveChat();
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

let bulk = null;
export const bulkRunning = () => Boolean(bulk);
export function stopBulk() {
    if (!bulk) return;
    bulk.stopped = true;
    if (bulk.message) cancel(bulk.message);
}

/** message object -> { mes, target, needed }: the count is refreshed often, the text rarely changes. */
const checked = new WeakMap();

function needsTranslation(message, target) {
    const known = checked.get(message);
    if (known && known.mes === message.mes && known.target === target) return known.needed;
    const needed = !isAlready(withoutSeals(seal(message.mes).text), target);
    checked.set(message, { mes: message.mes, target, needed });
    return needed;
}

export function untranslated() {
    const target = languageCode(settings().target);
    return ctx().chat.filter(message => !message.is_system && !message.is_user && message.mes?.trim() && !recordOf(message) && needsTranslation(message, target));
}

export async function translateAll(onProgress) {
    if (bulk) return null;
    const run = bulk = { stopped: false, message: null };
    const chat = ctx().getCurrentChatId();
    const list = untranslated();
    const total = { done: 0, failed: 0, all: list.length, stopped: false };
    let streak = 0;
    try {
        for (const message of list) {
            if (run.stopped || ctx().getCurrentChatId() !== chat) break;
            run.message = message;
            onProgress(total);
            const result = await translateMessage(message, { quiet: true });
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

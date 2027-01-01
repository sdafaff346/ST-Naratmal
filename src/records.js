// Translation records of the open chat: move them through a file, take over or remove what other
// translators left, and wipe them. Records are matched by the text itself, so message numbers do not matter.

import { KEY, STYLES, ctx } from './store.js';
import { hash } from './hash.js';
import { KEEP, cancelAll, pastOf, prepare, recordOf, strip } from './messages.js';

const APP = 'naratmal-records';
const FOREIGN = ['display_text', 'reasoning_display_text'];
const isObject = value => value && typeof value === 'object' && !Array.isArray(value);

/** Every stored version of a message: the one on screen first, then its other swipes. */
function slots(message) {
    const others = (message.swipe_info ?? []).flatMap((info, index) => index === message.swipe_id || !info?.extra ? [] : [{ message, extra: info.extra, mes: message.swipes?.[index] ?? '', date: info.send_date, swipe: index }]);
    return [{ message, extra: message.extra ??= {}, mes: message.mes ?? '', date: message.send_date, swipe: message.swipe_id ?? 0, live: true }, ...others];
}

const everySlot = () => ctx().chat.filter(message => !message.is_system).flatMap(slots);
const ours = ({ extra, mes }) => extra[KEY]?.hash === hash(mes) ? extra[KEY] : null;
const leftBehind = slot => FOREIGN.filter(key => typeof slot.extra[key] === 'string' && !(key === 'display_text' && ours(slot)));

/** Saves and draws the chat again. */
async function finish() {
    for (const message of ctx().chat) if (recordOf(message)) prepare(message);
    await ctx().saveChat();
    await ctx().reloadCurrentChat();
}

function syncLive(slot) {
    const info = slot.live && slot.message.swipe_info?.[slot.message.swipe_id];
    if (info) info.extra = structuredClone(slot.extra);
}

// ---- other translators

export function countForeign() {
    const found = everySlot().filter(slot => leftBehind(slot).length);
    const count = user => new Set(found.filter(slot => Boolean(slot.message.is_user) === user).map(slot => slot.message)).size;
    return { char: count(false), user: count(true) };
}

/** On the user's messages the shown text is usually what they typed, so those are only cleared on request. */
export async function clearForeign(withUser) {
    for (const slot of everySlot()) {
        if (slot.message.is_user && !withUser) continue;
        for (const key of leftBehind(slot)) delete slot.extra[key];
        syncLive(slot);
    }
    await finish();
}

export function adopt(slot) {
    slot.extra[KEY] = { direction: slot.message.is_user ? 'out' : 'in', hash: hash(slot.mes), text: slot.extra.display_text, footnotes: [], notes: [], leftover: [], view: 'translated' };
}

export async function adoptForeign() {
    const list = everySlot().filter(slot => slot.mes.trim() && slot.extra.display_text?.trim?.() && leftBehind(slot).includes('display_text'));
    for (const slot of list) {
        adopt(slot);
        syncLive(slot);
    }
    await finish();
    return list.length;
}

// ---- file

export function makeRecords() {
    const records = [];
    for (const slot of everySlot()) {
        const record = ours(slot);
        if (!record) continue;
        const { direction, text, footnotes, notes, scene, style, manual, past } = record;
        // The sent text goes along, so the file also fits a chat that still holds the typed words.
        const sent = direction === 'out' ? { sent: slot.mes } : {};
        // Who said it and when tells apart lines that are written the same.
        records.push({ hash: record.hash, user: Boolean(slot.message.is_user), date: slot.date, swipe: slot.swipe, direction, text, ...sent, footnotes, notes, scene, style, manual, past });
    }
    return { count: records.length, text: JSON.stringify({ app: APP, version: 1, records }) };
}

function cleanVersion(raw) {
    const list = value => Array.isArray(value) ? value : [];
    const words = value => typeof value === 'string' ? value : '';
    return {
        text: raw.text,
        footnotes: list(raw.footnotes).map(words),
        notes: list(raw.notes).filter(isObject).map(note => ({ source: words(note.source), meaning: words(note.meaning), used: words(note.used) })),
        scene: list(raw.scene).filter(isObject).map(item => ({ pair: words(item.pair), level: words(item.level), sense: words(item.sense) })).filter(item => item.pair && item.level),
        ...(STYLES.includes(raw.style) ? { style: raw.style } : {}),
        ...(raw.manual === true ? { manual: true } : {}),
    };
}

const whole = raw => isObject(raw) && typeof raw.text === 'string' && raw.text.trim();

/** Map.groupBy is missing in browsers of older phones. */
function groupBy(list, keyOf) {
    const groups = new Map();
    for (const item of list) groups.set(keyOf(item), [...groups.get(keyOf(item)) ?? [], item]);
    return groups;
}

export function readRecords(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('파일이 깨졌거나 번역 기록 파일이 아니에요.');
    }
    if (data?.app === 'naratmal-backup') throw new Error('설정 백업 파일이에요. 아래의 백업 불러오기를 써 주세요.');
    if (!isObject(data) || data.app !== APP || !Array.isArray(data.records)) throw new Error('나랏말 번역 기록 파일이 아니에요.');
    if (data.version !== 1) throw new Error('더 새로운 나랏말에서 만든 파일이에요. 나랏말을 먼저 업데이트해 주세요.');
    const entries = data.records.filter(raw => whole(raw) && typeof raw.hash === 'string' && ['in', 'out'].includes(raw.direction)).map(raw => ({
        // Files of older versions do not say who spoke. Only the user's own messages are sent in translation.
        user: raw.direction === 'out' ? true : typeof raw.user === 'boolean' ? raw.user : null,
        date: raw.date,
        swipe: raw.swipe,
        sent: raw.direction === 'out' && typeof raw.sent === 'string' && hash(raw.sent) === raw.hash ? raw.sent : undefined,
        record: {
            direction: raw.direction,
            hash: raw.hash,
            ...cleanVersion(raw),
            past: (Array.isArray(raw.past) ? raw.past : []).filter(whole).map(cleanVersion).slice(0, KEEP),
        },
    }));
    return { size: entries.length, records: groupBy(entries, entry => entry.record.hash), typed: groupBy(entries.filter(entry => entry.sent !== undefined), entry => hash(entry.record.text)) };
}

/**
 * Finds the record of each message. Lines that are written the same are told apart by their date, then by their order.
 * @returns {{found: Map<object, {record: object, sent?: string}>, unsure: number}} unsure: messages left alone because several records could be meant
 */
function pairUp({ records, typed }) {
    const groups = new Map();
    for (const slot of everySlot()) {
        const key = hash(slot.mes);
        const user = Boolean(slot.message.is_user);
        let list = (records.get(key) ?? []).filter(entry => entry.user === null || entry.user === user);
        const back = !list.length && slot.live && user && !ours(slot);
        if (back) list = typed.get(key) ?? [];
        if (!list.length) continue;
        const name = `${user}|${back}|${key}`;
        if (!groups.has(name)) groups.set(name, { back, list, slots: [] });
        groups.get(name).slots.push(slot);
    }
    const found = new Map();
    let unsure = 0;
    for (const { back, list, slots } of groups.values()) {
        const give = (slot, { record, sent }) => found.set(slot, back ? { record, sent } : { record });
        const rest = [...list];
        const left = slots.filter(slot => {
            const at = slot.date ? rest.findIndex(entry => entry.date === slot.date && entry.swipe === slot.swipe) : -1;
            if (at >= 0) give(slot, rest.splice(at, 1)[0]);
            return at < 0;
        });
        const alike = new Set(list.map(({ record, sent }) => JSON.stringify([record.text, record.footnotes, sent]))).size === 1;
        if (alike || rest.length === left.length) left.forEach((slot, index) => give(slot, rest[index] ?? list[0]));
        else unsure += left.length;
    }
    return { found, unsure };
}

/** What a file would do to the open chat. */
export function matchRecords(file) {
    const { found, unsure } = pairUp(file);
    const taken = [...found.keys()].filter(ours).length;
    return { all: file.size, fresh: found.size - taken, taken, unsure };
}

export async function applyRecords(file, replace) {
    let count = 0;
    const gist = item => JSON.stringify([cleanVersion(item), (item.past ?? []).map(({ text }) => text)]);
    for (const [slot, { record, sent }] of pairUp(file).found) {
        const old = ours(slot);
        if (old && !replace) continue;
        // The translation that was here moves to its list of earlier ones.
        const past = old ? pastOf(old, record.text) : [];
        const more = record.past.filter(item => item.text !== record.text && !past.some(({ text }) => text === item.text));
        // With the same words only what belongs to them comes from the file: notes, readings and speech levels.
        const made = { ...(old?.text === record.text ? old : {}), ...structuredClone(record), past: structuredClone([...past, ...more].slice(0, KEEP)), leftover: [], view: 'translated' };
        if (old && gist(old) === gist(made)) continue;
        if (sent !== undefined) {
            slot.message.mes = sent;
            if (slot.message.swipes) slot.message.swipes[slot.message.swipe_id ?? 0] = sent;
        }
        slot.extra[KEY] = made;
        syncLive(slot);
        count++;
    }
    await finish();
    return count;
}

// ---- earlier translations

export const countPast = () => everySlot().reduce((sum, slot) => sum + (ours(slot)?.past?.length ?? 0), 0);

export async function clearPast() {
    for (const slot of everySlot()) {
        const record = ours(slot);
        if (!record?.past?.length) continue;
        record.past = [];
        syncLive(slot);
    }
    await finish();
}

// ---- reset

export function countRecords() {
    const found = everySlot().filter(ours);
    return { char: found.filter(slot => ours(slot).direction === 'in').length, user: found.filter(slot => ours(slot).direction === 'out').length };
}

/** Removes every translation; messages the user typed get their own words back. */
export async function wipeRecords() {
    cancelAll();
    for (const slot of everySlot()) {
        if (!slot.extra[KEY]) continue;
        strip(slot.message, slot.extra, slot.live);
        syncLive(slot);
    }
    await finish();
}

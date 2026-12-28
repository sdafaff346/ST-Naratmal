import { chatScope, ctx, settings } from './store.js';

export function profiles() {
    try {
        return ctx().ConnectionManagerRequestService.getSupportedProfiles().map(({ id, name }) => ({ id, name }));
    } catch {
        return [];
    }
}

/** Profile for speech cards and bot type. helper: '' follows the translation model, 'current' is SillyTavern's own connection. */
export function helperProfile() {
    const { helper, profile } = settings();
    return helper === 'current' ? '' : helper || profile;
}

/** Tried when the translation model fails: null when there is none, '' is SillyTavern's own connection. */
export function spareProfile() {
    const { spare, profile } = settings();
    const model = spare === 'current' ? '' : spare;
    return !spare || model === profile ? null : model;
}

const abortError = () => Object.assign(new Error('취소했어요.'), { name: 'AbortError' });

/** Seconds a service asks to wait ("retry in 32.5s", "try again in 1m12s"), or null when it does not say. */
export function askedWait(text) {
    const [, hours = 0, minutes = 0, value = 0, unit = ''] = text.match(/(?:retry|try again) (?:in|after) (?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)\s*(ms|s))?/i) ?? [];
    const seconds = hours * 3600 + minutes * 60 + (parseFloat(value) || 0) / (unit.toLowerCase() === 'ms' ? 1000 : 1);
    return seconds ? Math.ceil(seconds) + 1 : null;
}

/** A relay or gateway closed the line before the answer was complete, usually because the answer took too long. */
const DROPPED = /premature close|unexpected end of json|gateway time-?out|\b(?:504|522|524)\b|relay stream error|socket hang up|econnreset|unexpected token '?</i;
/** A relay that already went round all its keys and regions. */
const RELAY_FULL = /모든 키 · 지역|every key in every region|구글 쪽 모델이 지금 붐벼요/i;

/** The longest pause that is still waited for. */
const PATIENCE = 90;

function explain(error) {
    const seen = new Set();
    const messages = [];
    for (let item = error; item && !seen.has(item); item = item.cause) {
        seen.add(item);
        const text = typeof item === 'string' ? item : item.message ?? item.error?.message;
        if (text && !messages.some(old => old.includes(text))) messages.push(text);
    }
    // The address of a relay may hold its password; it has no place in a line that ends up on screenshots.
    const detail = messages.filter(text => text !== 'API request failed').join(' / ').replace(/https?:\/\/\S+/g, '(주소)') || '연결에서 응답을 받지 못했어요.';
    const known = [
        [/blocked|prohibited|content.?filter|no candidate|candidate text empty/i, '모델이 이 글의 내용을 막았어요. 다른 모델이나 예비 모델로 해 보세요.'],
        [RELAY_FULL, '중계의 모든 키와 지역이 막혀 있어요. 잠시 뒤에 다시 하거나, 다른 모델로 바꿔 보세요.'],
        [DROPPED, '답이 다 오기 전에 연결이 끊겼어요. 답이 오래 걸리면 중계가 끊기도 해요.'],
        [/\b429\b|too many requests|rate limit|quota/i, '요청이 너무 잦거나 사용 한도를 넘었어요.'],
        [/\b401\b|unauthorized|invalid api key/i, 'API 키가 맞지 않아요. 커넥션 프로필을 확인해 주세요.'],
        [/failed to fetch|load failed|networkerror|econnrefused|enotfound/i, '모델 서버에 연결하지 못했어요.'],
    ].find(([pattern]) => pattern.test(detail))?.[1];
    const after = askedWait(detail);
    // Worth another try in a moment; an empty wallet or a used-up day is not. Google speaks of quota and billing even
    // when only the minute is full, so a short wait it asks for counts more than those words.
    const busy = after ? after <= PATIENCE : /per.?minute/i.test(detail) || DROPPED.test(detail) || RELAY_FULL.test(detail)
        || (/\b(?:429|500|502|503|504|529)\b|too many requests|rate limit|overloaded|service unavailable|bad gateway|internal server error|failed to fetch|load failed|networkerror|response not ok|unknown error occurred/i.test(detail) && !/insufficient|billing|credit|balance|per day|daily|quota/i.test(detail));
    // blocked: about this one text, not about the connection.
    return Object.assign(new Error(known ? `${known} (${detail.slice(0, 300)})` : detail.slice(0, 300)), { request: true, busy, after, slow: DROPPED.test(detail) || RELAY_FULL.test(detail), brief: known, blocked: Boolean(known?.startsWith('모델이 이 글')) });
}

/** Room for a model that thinks before it answers: its thoughts use up the same allowance. */
const LONG = 32768;
/** Connections whose answers were cut off once get the longer allowance until the page is reloaded. */
const needsLong = new Set();

/** The user's own stop strings are meant for the chat; inside a translation they would end the answer early. */
function hasStopStrings() {
    try {
        return JSON.parse(ctx().powerUserSettings?.custom_stopping_strings || '[]').length > 0;
    } catch {
        return false;
    }
}

/**
 * Chat presets may carry repetition penalties and a high temperature. They make role-play lively, but they push a
 * translation away from the particles, endings and names it has to repeat. Only what is out of range is replaced;
 * models that refuse these settings are left alone.
 */
export function calmer(profile) {
    const { model = '', preset: name } = ctx().extensionSettings.connectionManager?.profiles?.find(item => item.id === profile) ?? {};
    let preset;
    try {
        preset = name && ctx().getPresetManager?.('openai')?.getCompletionPresetByName(name);
    } catch { /* The preset is used as it is. */ }
    if (!preset || /claude|gpt-[5-9]|(^|\/)o\d/i.test(model)) return {};
    const change = {};
    for (const key of ['frequency_penalty', 'presence_penalty']) if (Number(preset[key]) > 0) change[key] = 0;
    if (Number(preset.repetition_penalty) > 1) change.repetition_penalty = 1;
    if (Number(preset.temperature) > 1) change.temperature = 1;
    return change;
}

async function send(messages, profile, signal, longer) {
    const context = ctx();
    const maxTokens = longer ? Math.min(65536, Math.max(LONG, settings().maxTokens * 2)) : settings().maxTokens;
    if (profile) {
        if (!profiles().some(item => item.id === profile)) throw new Error('고른 커넥션 프로필이 없어졌어요. 나랏말 설정에서 다시 골라 주세요.');
        const result = await context.ConnectionManagerRequestService.sendRequest(profile, messages, maxTokens, { stream: false, signal, extractData: true, includePreset: true }, { ...calmer(profile), ...(longer && hasStopStrings() ? { stop: ['⟦end⟧'] } : {}) });
        return typeof result === 'string' ? result : result?.content ?? '';
    }
    if (context.generateRawData && context.extractMessageFromData) {
        return context.extractMessageFromData(await context.generateRawData({ prompt: messages, responseLength: maxTokens }));
    }
    return context.generateRaw({ prompt: messages, responseLength: maxTokens, trimNames: false });
}

/** About how many tokens a text takes: a Korean, Japanese or Chinese letter nearly one each, others four letters to one. */
export function roughTokens(text) {
    const wide = (text.match(/[\u1100-\u11ff\u3040-\u30ff\u3130-\u318f\u3400-\u9fff\uac00-\ud7af]/g) ?? []).length;
    return Math.round(wide * .9 + (text.length - wide) / 4);
}

/** Adds one call to the tally of the chat it was made in. It is saved together with the chat. */
function tally(chat, messages, reply) {
    if (!chat || ctx().getCurrentChatId?.() !== chat) return;
    const scope = chatScope(true);
    const { calls = 0, sent = 0, got = 0 } = scope.used ?? {};
    scope.used = { calls: calls + 1, sent: sent + messages.reduce((sum, { content }) => sum + roughTokens(content), 0), got: got + roughTokens(String(reply ?? '')) };
}

/** SillyTavern's own connection only listens to its stop event; a running reply of the AI must not be stopped with it. */
function stopCurrent() {
    const { eventSource, eventTypes, isGenerating } = ctx();
    if (eventTypes?.GENERATION_STOPPED && !isGenerating?.()) eventSource.emit(eventTypes.GENERATION_STOPPED);
}

/** Seconds to wait before a busy model is asked again, unless it names a time. Together they outlast a limit per minute. */
export const WAITS = [5, 15, 45];

function pause(seconds, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return void reject(abortError());
        const stop = () => {
            clearTimeout(timer);
            reject(abortError());
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', stop);
            resolve();
        }, seconds * 1000);
        signal?.addEventListener('abort', stop, { once: true });
    });
}

/**
 * One answer from a model.
 * @param {{longer?: boolean, patient?: boolean, onWait?: (seconds: number) => void}} options longer: the answer before this one was cut off. patient: a busy model is asked again after a while
 */
export async function request(messages, signal, profile = settings().profile, { longer = false, patient = true, onWait = () => {} } = {}) {
    for (let turn = 0; ; turn++) {
        try {
            return await call(messages, signal, profile, longer);
        } catch (error) {
            // Whoever failed slowly has already done its own waiting, a minute or more each time.
            if (!error.busy || !patient || turn >= (error.slow ? 1 : WAITS.length)) throw error;
            const seconds = error.after ?? (error.slow ? WAITS[1] : WAITS[turn]);
            onWait(seconds);
            await pause(seconds, signal);
            onWait(0);
        }
    }
}

/** One model call with timeout and cancel. */
async function call(messages, signal, profile, longer) {
    if (signal?.aborted) throw abortError();
    const chat = ctx().getCurrentChatId?.();
    const controller = new AbortController();
    const halt = () => {
        controller.abort();
        if (!profile) stopCurrent();
    };
    const seconds = settings().timeout;
    let timer;
    let onAbort;
    const stop = new Promise((_, reject) => {
        timer = setTimeout(() => {
            reject(Object.assign(new Error(`${seconds}초 동안 답이 없어서 멈췄어요. 나랏말 설정의 ‘세부’에서 기다리는 시간을 늘릴 수 있어요.`), { request: true }));
            halt();
        }, seconds * 1000);
        onAbort = () => {
            reject(abortError());
            halt();
        };
        signal?.addEventListener('abort', onAbort, { once: true });
    });
    try {
        const reply = await Promise.race([send(messages, profile, controller.signal, longer || needsLong.has(profile)).catch(error => { throw explain(error); }), stop]);
        tally(chat, messages, reply);
        if (longer) needsLong.add(profile);
        return reply;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
    }
}

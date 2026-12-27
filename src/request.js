import { ctx, settings } from './store.js';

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

const abortError = () => Object.assign(new Error('취소했어요.'), { name: 'AbortError' });

function explain(error) {
    const seen = new Set();
    const messages = [];
    for (let item = error; item && !seen.has(item); item = item.cause) {
        seen.add(item);
        const text = typeof item === 'string' ? item : item.message ?? item.error?.message;
        if (text && !messages.some(old => old.includes(text))) messages.push(text);
    }
    const detail = messages.filter(text => text !== 'API request failed').join(' / ') || '연결에서 응답을 받지 못했어요.';
    const known = [
        [/\b429\b|too many requests|rate limit|quota/i, '요청이 너무 잦거나 사용 한도를 넘었어요.'],
        [/\b401\b|unauthorized|invalid api key/i, 'API 키가 맞지 않아요. 커넥션 프로필을 확인해 주세요.'],
        [/failed to fetch|econnrefused|enotfound/i, '모델 서버에 연결하지 못했어요.'],
    ].find(([pattern]) => pattern.test(detail))?.[1];
    return Object.assign(new Error(known ? `${known} (${detail.slice(0, 300)})` : detail.slice(0, 300)), { request: true });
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

/**
 * One model call with timeout and cancel. The current-connection path cannot be cut off, so its late answer is ignored.
 * @param {{longer?: boolean}} options longer: the answer before this one was cut off
 */
export async function request(messages, signal, profile = settings().profile, { longer = false } = {}) {
    if (signal?.aborted) throw abortError();
    const controller = new AbortController();
    const seconds = settings().timeout;
    let timer;
    let onAbort;
    const stop = new Promise((_, reject) => {
        timer = setTimeout(() => {
            reject(Object.assign(new Error(`${seconds}초 동안 답이 없어서 멈췄어요.`), { request: true }));
            controller.abort();
        }, seconds * 1000);
        onAbort = () => {
            reject(abortError());
            controller.abort();
        };
        signal?.addEventListener('abort', onAbort, { once: true });
    });
    try {
        const reply = await Promise.race([send(messages, profile, controller.signal, longer || needsLong.has(profile)).catch(error => { throw explain(error); }), stop]);
        if (longer) needsLong.add(profile);
        return reply;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
    }
}

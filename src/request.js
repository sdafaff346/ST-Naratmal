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
        [/429|too many requests|rate limit|quota/i, '요청이 너무 잦거나 사용 한도를 넘었어요.'],
        [/401|unauthorized|invalid api key/i, 'API 키가 맞지 않아요. 커넥션 프로필을 확인해 주세요.'],
        [/failed to fetch|econnrefused|enotfound/i, '모델 서버에 연결하지 못했어요.'],
    ].find(([pattern]) => pattern.test(detail))?.[1];
    return Object.assign(new Error(known ? `${known} (${detail.slice(0, 300)})` : detail.slice(0, 300)), { request: true });
}

async function send(messages, profile, signal) {
    const context = ctx();
    const { maxTokens } = settings();
    if (profile) {
        if (!profiles().some(item => item.id === profile)) throw new Error('고른 커넥션 프로필이 없어졌어요. 나랏말 설정에서 다시 골라 주세요.');
        const result = await context.ConnectionManagerRequestService.sendRequest(profile, messages, maxTokens, { stream: false, signal, extractData: true, includePreset: true });
        return typeof result === 'string' ? result : result?.content ?? '';
    }
    if (context.generateRawData && context.extractMessageFromData) {
        return context.extractMessageFromData(await context.generateRawData({ prompt: messages, responseLength: maxTokens }));
    }
    return context.generateRaw({ prompt: messages, responseLength: maxTokens, trimNames: false });
}

/** One model call with timeout and cancel. The current-connection path cannot be cut off, so its late answer is ignored. */
export async function request(messages, signal, profile = settings().profile) {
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
        return await Promise.race([send(messages, profile, controller.signal).catch(error => { throw explain(error); }), stop]);
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
    }
}

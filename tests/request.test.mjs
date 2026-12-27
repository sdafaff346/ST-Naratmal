import test from 'node:test';
import assert from 'node:assert/strict';
import { WAITS, askedWait, calmer, helperProfile, request, spareProfile } from '../src/request.js';

const used = [];
const sizes = [];
const user = { custom_stopping_strings: '["</"]' };
const data = {};
globalThis.SillyTavern = { getContext: () => ({
    powerUserSettings: user,
    extensionSettings: { naratmal: data },
    ConnectionManagerRequestService: {
        getSupportedProfiles: () => [{ id: 'cheap', name: 'A' }, { id: 'smart', name: 'B' }],
        sendRequest: async (id, _, max, __, extra) => { used.push(id); sizes.push([max, extra?.stop]); return { content: 'ok' }; },
    },
    generateRaw: async () => { used.push('connected'); return 'ok'; },
}) };

test('the helper follows the translation model until it gets its own', async () => {
    for (const [profile, helper, expected] of [
        ['cheap', '', ['cheap', 'cheap']],
        ['cheap', 'smart', ['cheap', 'smart']],
        ['cheap', 'current', ['cheap', 'connected']],
        ['', 'smart', ['connected', 'smart']],
        ['', '', ['connected', 'connected']],
    ]) {
        used.length = 0;
        Object.assign(data, { profile, helper });
        await request([]);
        await request([], undefined, helperProfile());
        assert.deepEqual(used, expected);
    }
});

test('a deleted helper profile fails clearly and leaves translation alone', async () => {
    Object.assign(data, { profile: 'cheap', helper: 'gone' });
    await assert.rejects(request([], undefined, helperProfile()), /커넥션 프로필이 없어졌어요/);
    assert.equal(await request([]), 'ok');
});

test('a cut-off connection gets a longer allowance and no stop strings from then on', async () => {
    Object.assign(data, { profile: 'cheap', helper: '', maxTokens: 8192 });
    sizes.length = 0;
    await request([]);
    await request([], undefined, undefined, { longer: true });
    await request([]);
    await request([], undefined, 'smart');
    assert.deepEqual(sizes, [[8192, undefined], [32768, ['⟦end⟧']], [32768, ['⟦end⟧']], [8192, undefined]]);
});

test('penalties and heat of a chat preset stay out of the translation', () => {
    const preset = { temperature: 1.4, frequency_penalty: 0.6, presence_penalty: 0, repetition_penalty: 1 };
    const context = SillyTavern.getContext;
    const use = model => {
        SillyTavern.getContext = () => ({ ...context(), extensionSettings: { connectionManager: { profiles: [{ id: 'a', model, preset: 'Lively' }] } }, getPresetManager: () => ({ getCompletionPresetByName: () => preset }) });
        return calmer('a');
    };
    assert.deepEqual(use('gemini-x'), { frequency_penalty: 0, temperature: 1 });
    assert.deepEqual(use('anthropic/claude-x'), {});
    assert.deepEqual(use('openai/gpt-5'), {});
    preset.temperature = 0.8;
    preset.frequency_penalty = 0;
    assert.deepEqual(use('gemini-x'), {});
    SillyTavern.getContext = context;
    assert.deepEqual(calmer('cheap'), {});
});

test('a busy model is asked again, an empty wallet is not, and cancelling ends the wait', async () => {
    const context = SillyTavern.getContext;
    let calls = 0;
    let answer;
    SillyTavern.getContext = () => ({ ...context(), ConnectionManagerRequestService: { getSupportedProfiles: () => [{ id: 'cheap', name: 'A' }], sendRequest: async () => { calls++; return answer(); } } });
    Object.assign(data, { profile: 'cheap', helper: '' });
    const old = WAITS.splice(0, WAITS.length, .01, .01);
    const busy = () => { throw new Error('Too Many Requests'); };
    const waits = [];
    answer = () => calls < 3 ? busy() : { content: 'warm' };
    assert.equal(await request([], undefined, 'cheap', { onWait: seconds => waits.push(seconds) }), 'warm');
    assert.deepEqual(waits, [.01, 0, .01, 0]);
    calls = 0;
    answer = busy;
    await assert.rejects(request([], undefined, 'cheap'), /사용 한도/);
    assert.equal(calls, 3);
    calls = 0;
    await assert.rejects(request([], undefined, 'cheap', { patient: false }));
    answer = () => { throw new Error('429 insufficient balance'); };
    await assert.rejects(request([], undefined, 'cheap'));
    assert.equal(calls, 2);
    answer = busy;
    WAITS.splice(0, 2, 60, 60);
    const stop = new AbortController();
    await assert.rejects(request([], stop.signal, 'cheap', { onWait: () => setTimeout(() => stop.abort(), 5) }), { name: 'AbortError' });
    WAITS.splice(0, 2, ...old);
    SillyTavern.getContext = context;
});

test('a wait the service names is read, and a full minute is told from an empty wallet', async () => {
    for (const [text, seconds] of [['Please retry in 32.5s.', 34], ['Please try again in 1m12s', 73], ['try again in 350ms', 2], ['retry in 5h3m', 18181], ['Too Many Requests', null]]) assert.equal(askedWait(text), seconds, text);
    const context = SillyTavern.getContext;
    let text;
    SillyTavern.getContext = () => ({ ...context(), ConnectionManagerRequestService: { getSupportedProfiles: () => [{ id: 'cheap', name: 'A' }], sendRequest: async () => { throw new Error(text); } } });
    Object.assign(data, { profile: 'cheap', helper: '' });
    for (const [message, busy, blocked] of [
        ['You exceeded your current quota, please check your plan and billing details. Please retry in 20.1s.', true, false],
        ['You exceeded your current quota, please check your plan and billing details.', false, false],
        ['quota exceeded. Please retry in 9h2m1s', false, false],
        ['Failed to fetch', true, false],
        ['API returned no candidate\nPrompt was blocked due to : PROHIBITED_CONTENT', false, true],
    ]) {
        text = message;
        await assert.rejects(request([], undefined, 'cheap', { patient: false }), error => {
            assert.deepEqual([error.busy, error.blocked], [busy, blocked], message);
            return true;
        });
    }
    SillyTavern.getContext = context;
});

test('a relay that dropped the line or ran out of keys is asked once more, and its address stays out of the message', async () => {
    const context = SillyTavern.getContext;
    const old = WAITS.splice(0, WAITS.length, .01, .01, .01);
    let text;
    let calls;
    SillyTavern.getContext = () => ({ ...context(), ConnectionManagerRequestService: { getSupportedProfiles: () => [{ id: 'cheap', name: 'A' }], sendRequest: async () => { calls++; throw new Error('API request failed', { cause: new Error(text) }); } } });
    Object.assign(data, { profile: 'cheap', helper: '' });
    for (const [message, times, slow] of [
        ['Invalid response body while trying to fetch https://relay.example/secret/v1/chat/completions: Premature close', 2, true],
        ['Unexpected end of JSON input', 2, true],
        ['Gateway Timeout', 2, true],
        ['60초 동안 5번 돌려 봤지만 모든 키 · 지역이 막혔어요.', 2, true],
        ['모든 키 · 지역이 429 예요 (Every key in every region returned 429). You exceeded your current quota, please check your plan and billing details.', 2, true],
        ['Unknown error occurred', 4, false],
        ['구글 인증에 실패했어요. 서비스 계정 JSON 이 맞는지 확인하세요.', 1, false],
    ]) {
        text = message;
        calls = 0;
        await assert.rejects(request([], undefined, 'cheap'), error => {
            assert.equal(error.slow, slow, message);
            assert.doesNotMatch(error.message, /relay\.example|secret/);
            return true;
        });
        assert.equal(calls, times, message);
    }
    WAITS.splice(0, WAITS.length, ...old);
    SillyTavern.getContext = context;
});

test('cancelling the connected model tells SillyTavern, but never in the middle of a reply', async () => {
    const context = SillyTavern.getContext;
    const told = [];
    let replying = false;
    SillyTavern.getContext = () => ({ ...context(), generateRaw: () => new Promise(() => {}), isGenerating: () => replying, eventTypes: { GENERATION_STOPPED: 'stopped' }, eventSource: { emit: name => told.push(name) } });
    for (replying of [false, true]) {
        const stop = new AbortController();
        const waiting = request([], stop.signal, '');
        stop.abort();
        await assert.rejects(waiting, { name: 'AbortError' });
    }
    assert.deepEqual(told, ['stopped']);
    SillyTavern.getContext = context;
});

test('the spare model stands in only when it is another one', () => {
    for (const [profile, spare, expected] of [['cheap', '', null], ['cheap', 'smart', 'smart'], ['cheap', 'cheap', null], ['cheap', 'current', ''], ['', 'current', null]]) {
        Object.assign(data, { profile, spare });
        assert.equal(spareProfile(), expected);
    }
    data.spare = '';
});

test('what a chat used is counted in that chat', async () => {
    const context = SillyTavern.getContext;
    const chatMetadata = {};
    SillyTavern.getContext = () => ({ ...context(), chatMetadata, getCurrentChatId: () => 'bakery' });
    data.profile = 'cheap';
    await request([{ role: 'user', content: '빵'.repeat(10) }]);
    await request([{ role: 'user', content: 'warm'.repeat(10) }]);
    assert.deepEqual(chatMetadata.naratmal.used, { calls: 2, sent: 19, got: 2 });
    SillyTavern.getContext = context;
});

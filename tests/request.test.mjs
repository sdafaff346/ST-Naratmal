import test from 'node:test';
import assert from 'node:assert/strict';
import { WAITS, calmer, helperProfile, request, spareProfile } from '../src/request.js';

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
    const old = WAITS.splice(0, 2, .01, .01);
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

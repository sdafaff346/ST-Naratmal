import test from 'node:test';
import assert from 'node:assert/strict';
import { calmer, helperProfile, request } from '../src/request.js';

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

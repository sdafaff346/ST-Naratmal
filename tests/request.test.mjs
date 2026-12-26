import test from 'node:test';
import assert from 'node:assert/strict';
import { helperProfile, request } from '../src/request.js';

const used = [];
const data = {};
globalThis.SillyTavern = { getContext: () => ({
    extensionSettings: { naratmal: data },
    ConnectionManagerRequestService: {
        getSupportedProfiles: () => [{ id: 'cheap', name: 'A' }, { id: 'smart', name: 'B' }],
        sendRequest: async id => { used.push(id); return { content: 'ok' }; },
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

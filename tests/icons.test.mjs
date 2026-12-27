import test from 'node:test';
import assert from 'node:assert/strict';

const extensionSettings = {};
globalThis.SillyTavern = { getContext: () => ({ extensionSettings, saveSettingsDebounced() {} }) };
globalThis.document = { getElementById: () => null };
const { bringOut, outside } = await import('../src/icons.js');
const { settings } = await import('../src/store.js');

test('every icon waits behind the dots until it is brought out', () => {
    assert.deepEqual(outside(), []);
    bringOut('again', true);
    bringOut('hat', true);
    assert.deepEqual(outside(), ['hat', 'again']);
    bringOut('hat', false);
    assert.equal(settings().outside, 'again');
});

test('names that are not icons are ignored', () => {
    settings().outside = 'toString,copy,nothing';
    assert.deepEqual(outside(), ['copy']);
});

// Nothing the user or a character wrote may get lost or end up with someone else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRecords, makeRecords, matchRecords, readRecords, wipeRecords } from '../src/records.js';
import { addMissing, applyBackup, readBackup } from '../src/backup.js';
import { isUnwanted, removeTranslations, restoreTranslations } from '../src/messages.js';
import { translateInput } from '../src/input.js';
import { splitText } from '../src/engine.js';
import { characterScope, commonScope, settings } from '../src/store.js';
import { hash } from '../src/hash.js';

let chat = [];
let id = 'bakery';
const box = { value: '', dispatchEvent() {} };
const extensionSettings = {};
const toasts = [];
globalThis.toastr = { info: text => toasts.push(text), error: text => toasts.push(text), warning: text => toasts.push(text), clear() {} };
globalThis.document = { querySelector: () => null, getElementById: name => name === 'send_textarea' ? box : null };
globalThis.SillyTavern = { getContext: () => ({
    chat, chatMetadata: {}, extensionSettings, characters: [], name1: 'Baker', getCurrentChatId: () => id, saveChat: async () => {}, reloadCurrentChat: async () => {},
    generateRaw: async () => '<translation>Is the bread still warm?</translation>',
}) };

const says = (mes, text, { user = false, date, ...more } = {}) => ({
    name: user ? 'Baker' : 'Mabel', is_user: user, mes, send_date: date,
    extra: text ? { naratmal: { direction: user ? 'out' : 'in', hash: hash(mes), text, footnotes: [], notes: [], view: 'translated', ...more } } : {},
});
const shown = () => chat.map(message => message.extra.display_text);

test('what the user sent never lands on a character who said the same', async () => {
    chat = [says('Yes.', '그래', { user: true })];
    const file = makeRecords().text;
    const old = JSON.stringify({ ...JSON.parse(file), records: JSON.parse(file).records.map(({ user, date, swipe, ...rest }) => rest) });
    for (const text of [file, old]) {
        chat = [says('Yes.'), says('Yes.', '', { user: true })];
        assert.equal(await applyRecords(readRecords(text), false), 1);
        assert.deepEqual(shown(), [undefined, '그래']);
        await wipeRecords();
        assert.deepEqual(chat.map(message => message.mes), ['Yes.', '그래']);
    }
    // Chats in which an earlier version already mixed them up.
    chat = [says('Yes.', '그래', { direction: 'out' })];
    await wipeRecords();
    assert.equal(chat[0].mes, 'Yes.');
});

test('lines written the same keep their own translations', async () => {
    const two = (...texts) => [says('Yes.', texts[0], { date: 'one' }), says('Yes.', texts[1], { date: 'two' })];
    chat = two('응', '네');
    const file = readRecords(makeRecords().text);
    assert.equal(file.size, 2);
    chat = two();
    await applyRecords(file, false);
    assert.deepEqual(shown(), ['응', '네']);
    // A part of the chat: the date tells which one it is.
    chat = [two()[1]];
    await applyRecords(file, false);
    assert.deepEqual(shown(), ['네']);
    // Without dates the order decides, and only when the numbers fit.
    chat = [says('Yes.'), says('Yes.')];
    await applyRecords(file, false);
    assert.deepEqual(shown(), ['응', '네']);
    chat = [says('Yes.')];
    assert.deepEqual(matchRecords(file), { all: 2, fresh: 0, taken: 0, unsure: 1 });
    assert.equal(await applyRecords(file, false), 0);
    assert.deepEqual(shown(), [undefined]);
});

test('messages of the same minute and equal translations still find their place', async () => {
    chat = [says('Yes.', '응', { date: 'now' }), says('Yes.', '네', { date: 'now' })];
    const file = readRecords(makeRecords().text);
    chat = [says('Yes.', '', { date: 'now' }), says('Yes.', '', { date: 'now' })];
    await applyRecords(file, false);
    assert.deepEqual(shown(), ['응', '네']);
    chat = [says('Yes.', '응')];
    const one = readRecords(makeRecords().text);
    chat = [says('Yes.'), says('Yes.'), says('Yes.')];
    assert.equal(await applyRecords(one, false), 3);
});

test('swipes written the same keep their own translations', async () => {
    const message = (first, second) => ({ ...says('Yes.', first), swipe_id: 0, swipes: ['Yes.', 'Yes.'], swipe_info: [{ extra: {} }, { extra: says('Yes.', second).extra }] });
    chat = [message('응', '네')];
    const file = readRecords(makeRecords().text);
    chat = [message()];
    await applyRecords(file, false);
    assert.deepEqual([chat[0].extra.naratmal.text, chat[0].swipe_info[1].extra.naratmal.text], ['응', '네']);
});

test('replacing also brings the notes when the words are the same', async () => {
    chat = [says('Rye.', '호밀⟦n1⟧.', { footnotes: ['검은 빵에 써요.'], past: [{ text: '라이.' }] })];
    const file = readRecords(makeRecords().text);
    chat = [says('Rye.', '호밀⟦n1⟧.', { footnotes: ['옛 풀이'], past: [{ text: '귀리.' }], book: 'kept' })];
    assert.equal(await applyRecords(file, false), 0);
    assert.equal(await applyRecords(file, true), 1);
    const { footnotes, past, book } = chat[0].extra.naratmal;
    assert.deepEqual([footnotes, past.map(item => item.text), book], [['검은 빵에 써요.'], ['귀리.', '라이.'], 'kept']);
    assert.equal(await applyRecords(file, true), 0);
});

test('a backup with missing parts changes nothing, an empty one is allowed', () => {
    settings().characters = {};
    characterScope('mabel.png', true).instruction = '짧게';
    const file = more => JSON.stringify({ app: 'naratmal-backup', version: 1, ...more });
    for (const broken of [{}, { settings: {}, common: {} }, { settings: {}, characters: {} }, { common: {}, characters: {} }, { settings: {}, common: {}, characters: { 'mabel.png': null } }]) assert.throws(() => readBackup(file(broken)), /빠진/);
    assert.equal(characterScope('mabel.png').instruction, '짧게');
    applyBackup(readBackup(file({ settings: {}, common: {}, characters: {} })), true);
    assert.deepEqual(settings().characters, {});
});

test('filling gaps keeps the name of the work', () => {
    const scope = commonScope();
    scope.bot = { origin: '', type: '', work: 'Night Oven' };
    const extra = structuredClone(scope);
    addMissing(scope, { ...extra, bot: { origin: 'fan', type: '', work: '' } });
    assert.deepEqual(scope.bot, { origin: 'fan', type: '', work: 'Night Oven' });
    addMissing(scope, { ...extra, bot: { origin: 'original', type: 'single', work: 'Other' } });
    assert.deepEqual(scope.bot, { origin: 'fan', type: 'single', work: 'Night Oven' });
});

test('typed words come back only in the chat they were typed in', async () => {
    id = 'bakery';
    box.value = '빵 아직 따뜻해요?';
    await translateInput();
    assert.equal(box.value, 'Is the bread still warm?');
    id = 'harbour';
    await translateInput();
    assert.equal(box.value, 'Is the bread still warm?');
    id = 'bakery';
    await translateInput();
    assert.equal(box.value, '빵 아직 따뜻해요?');
});

test('a removed translation is remembered for that message alone', async () => {
    chat = [says('Yes.', '응'), says('Yes.')];
    const gone = [];
    await removeTranslations([chat[0]], gone);
    assert.deepEqual(chat.map(isUnwanted), [true, false]);
    id = 'harbour';
    assert.equal(isUnwanted(chat[0]), false);
    id = 'bakery';
    await restoreTranslations(gone);
    assert.equal(isUnwanted(chat[0]), false);
});

test('text without sentence ends is cut, and nothing in it breaks', () => {
    const endless = ['a'.repeat(9000), 'warm bread '.repeat(900), '빵🥖'.repeat(4000), '👩🏽‍🍳'.repeat(2000), `${'가'.repeat(6998)}⟦12⟧${'나'.repeat(3000)}`, 'e\u0301'.repeat(5000)];
    for (const text of endless) {
        const parts = splitText(text);
        assert.ok(parts.length > 1 && parts.every(part => part.length <= 7000));
        assert.equal(parts.join(''), text);
        for (const part of parts) {
            assert.ok(part.isWellFormed());
            assert.doesNotMatch(part, /^[\p{M}\u200D]|\u200D$|⟦\d*$|^\d*⟧/u);
        }
    }
    assert.ok(splitText(endless[1]).every(part => /^warm|^bread/.test(part)));
    // A short sentence is not torn apart when an answer was cut off.
    assert.equal(splitText('a'.repeat(900), 540).length, 1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { align, cut, join, mix } from '../src/pairs.js';
import { basis, staleReasons } from '../src/stale.js';
import { addFixes } from '../src/memory.js';
import { newCard } from '../src/cards.js';
import { newWord } from '../src/words.js';
import { hash } from '../src/hash.js';
import { characterScope, commonScope, chatScope, resolveScopes } from '../src/store.js';
import { combine, outdated, recordOf, saveEdit } from '../src/messages.js';

let chat = [];
let chatMetadata = {};
let extensionSettings = {};
globalThis.document = { querySelector: () => null };
globalThis.SillyTavern = { getContext: () => ({ chat, chatMetadata, extensionSettings, characters: [{ name: 'Mabel', avatar: 'mabel.png' }], characterId: 0, name1: 'Robin', getCurrentChatId: () => 'bakery', saveChat: async () => {}, saveMetadata: async () => {}, saveSettingsDebounced() {} }) };
const reply = (mes, text, more = {}) => ({ name: 'Mabel', mes, swipe_id: 0, swipes: [mes], swipe_info: [{ extra: {} }], extra: { naratmal: { direction: 'in', hash: hash(mes), text, footnotes: [], view: 'translated', ...more } } });
const fresh = () => { chat = []; chatMetadata = {}; extensionSettings = {}; };

test('texts are cut and put back unchanged, a code fence in one piece', () => {
    for (const text of ['one', 'one\n\ntwo\n \nthree', 'a\n\n```\nx\n\ny\n```\n\nb', '```\nopen\n\nend']) assert.equal(join(cut(text)), text);
    assert.equal(cut('a\n\n```\nx\n\ny\n```\n\nb').parts.length, 3);
});

test('pairs fall back from paragraphs to lines to the whole text', () => {
    assert.deepEqual(align('A\n\nB', '가\n\n나').map(item => item.parts), [['A', 'B'], ['가', '나']]);
    assert.deepEqual(align('A\nB', '가\n\n나').map(item => item.parts), [['A', 'B'], ['가', '나']]);
    assert.deepEqual(align('A\n\nB\n\nC', '가\n나').map(item => item.parts.length), [1, 1]);
});

test('chosen pieces bring their footnotes, numbered in reading order', () => {
    const left = { text: '가⟦n1⟧\n\n나⟦n2⟧', footnotes: ['왼1', '왼2'] };
    const right = { text: '다⟦n1⟧\n\n라⟦n2⟧', footnotes: ['오1', '오2'] };
    assert.deepEqual(mix(left, right, [true, false]), { text: '다⟦n1⟧\n\n나⟦n2⟧', footnotes: ['오1', '왼2'] });
    assert.deepEqual(mix(left, right, [false, true]), { text: '가⟦n1⟧\n\n라⟦n2⟧', footnotes: ['왼1', '오2'] });
});

test('the closest notebook wins and all chats share the first one', () => {
    fresh();
    commonScope().words.push(newWord({ source: 'Night Oven', target: '밤의 화덕' }), newWord({ source: 'Guild', target: '조합' }));
    characterScope('mabel.png', true).words.push(newWord({ source: 'Guild', target: '길드' }));
    const words = () => resolveScopes({ name: 'Mabel' }).words.map(word => word.target).sort();
    assert.deepEqual(words(), ['길드', '밤의 화덕']);
    chatScope(true).fresh.words = true;
    assert.deepEqual(words(), ['밤의 화덕', '조합']);
});

test('a changed word or voice marks only the translations it touches', () => {
    fresh();
    const words = [newWord({ source: 'Night Oven', target: '밤의 화덕' })];
    const cards = [newCard({ name: 'Mabel', level: '반말' })];
    const at = { source: 'Mabel opened the Night Oven.', speaker: 'Mabel', user: 'Robin' };
    const record = { text: '메이블이 밤의 화덕을 열었다.', ...basis({ ...at, words, cards }) };
    assert.deepEqual(staleReasons(record, { ...at, words, cards }), []);
    assert.deepEqual(staleReasons(record, { ...at, words: [newWord({ source: 'Night Oven', target: '야간 화덕' })], cards }), ['Night Oven → 야간 화덕']);
    assert.deepEqual(staleReasons(record, { ...at, words, cards: [newCard({ name: 'Mabel', level: '해요체' })] }), ['Mabel의 말씨']);
    assert.deepEqual(staleReasons(record, { ...at, words, cards: [...cards, newCard({ name: 'Theo', level: '해체' })] }), []);
    // The model already refused this word once: asking for ever would not help.
    assert.deepEqual(staleReasons({ ...record, text: '메이블이 화로를 열었다.' }, { ...at, words, cards }), []);
    // Another persona is not another voice.
    const teasing = [newCard({ name: 'Mabel', habits: 'teases Robin' })];
    const other = [newCard({ name: 'Mabel', habits: 'teases Kim' })];
    assert.deepEqual(staleReasons({ text: 'x', ...basis({ ...at, words: [], cards: teasing }) }, { ...at, user: 'Kim', words: [], cards: other }), []);
});

test('hand-made translations are never called outdated', () => {
    fresh();
    commonScope().words.push(newWord({ source: 'Night Oven', target: '밤의 화덕' }));
    chat = [reply('The Night Oven.', '야간 오븐.'), reply('A Night Oven.', '야간 오븐.', { manual: true }), reply('Bread.', '빵.')];
    assert.deepEqual([...outdated().keys()], [chat[0]]);
});

test('a rewritten line is kept with the character and forgets its former wording', async () => {
    fresh();
    chat = [reply('Eat.', '드세요.')];
    await saveEdit(chat[0], '먹어.');
    assert.deepEqual(characterScope('mabel.png').fixes, [{ before: '드세요.', after: '먹어.' }]);
    await saveEdit(chat[0], '먹어 봐.');
    assert.deepEqual(characterScope('mabel.png').fixes, [{ before: '드세요.', after: '먹어 봐.' }]);
    chatMetadata = {};
    assert.equal(resolveScopes({ name: 'Mabel' }).fixes.length, 1);
    const list = [];
    addFixes(list, Array.from({ length: 50 }, (_, index) => [`a${index}`, `b${index}`]));
    assert.deepEqual([list.length, list.at(-1).after], [40, 'b49']);
});

test('combining keeps the former translation and changes nothing without a pick', async () => {
    fresh();
    chat = [reply('A\n\nB', '가\n\n나')];
    await combine(chat[0], { text: '다\n\n라', footnotes: [] }, [false, false]);
    assert.equal(recordOf(chat[0]).text, '가\n\n나');
    await combine(chat[0], { text: '다\n\n라', footnotes: [] }, [false, true]);
    assert.equal(recordOf(chat[0]).text, '가\n\n라');
    assert.deepEqual(recordOf(chat[0]).past.map(item => item.text), ['가\n\n나']);
});

test('a backup carries the shared notebook and the rewritten lines', async () => {
    const { applyBackup, makeBackup, readBackup } = await import('../src/backup.js');
    fresh();
    commonScope().words.push(newWord({ source: 'Night Oven', target: '밤의 화덕' }));
    addFixes(characterScope('mabel.png', true).fixes, [['드세요.', '먹어.']]);
    const file = makeBackup();
    const data = readBackup(typeof file === 'string' ? file : file.text ?? JSON.stringify(file));
    fresh();
    applyBackup(data, true);
    assert.equal(commonScope().words[0].target, '밤의 화덕');
    assert.deepEqual(characterScope('mabel.png').fixes, [{ before: '드세요.', after: '먹어.' }]);
});

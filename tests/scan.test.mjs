import test from 'node:test';
import assert from 'node:assert/strict';
import { bookNames, pack, scan } from '../src/analysis.js';
import { parseReply } from '../src/engine.js';
import { seal, unseal } from '../src/seal.js';
import { parseJson } from '../src/cards.js';
import { buildScan } from '../src/prompt.js';

let replies = [];
let sent = [];
globalThis.SillyTavern = { getContext: () => ({
    name1: 'Mina', extensionSettings: {}, chat: [], characters: [],
    generateRawData: async ({ prompt }) => { sent.push(prompt); const next = replies.shift(); if (next instanceof Error) throw next; return next; },
    extractMessageFromData: data => data,
}) };
const run = (parts, extra = {}) => { sent = []; return scan({ parts, cards: [], words: [], want: { cards: true, words: true }, target: 'Korean', ...extra }); };
const reply = (cards, words = []) => JSON.stringify({ type: 'multi', origin: 'original', cards, words });

test('pack keeps everything that fits and drops the oldest chat first', () => {
    const lines = Array.from({ length: 30 }, (_, index) => `${index}`.padEnd(50, '.'));
    const all = pack('card', lines, { part: 1000, most: 6 });
    assert.equal(all.left, 0);
    assert.ok(all.parts.every(part => part.length <= 1000));
    const some = pack('card', lines, { part: 200, most: 3 });
    assert.ok(some.left > 0);
    assert.ok(some.parts.at(-1).includes('29.'));
    assert.ok(!some.parts.join().includes('0'.padEnd(50, '.')) || some.left === 0);
    assert.equal(pack('x'.repeat(450), [], { part: 200, most: 6 }).parts.length, 3);
    assert.deepEqual(pack('', ['a', 'b'], { part: 100, most: 2 }).parts, ['a\n\nb']);
});

test('scan collects over the parts without repeats, the user or known entries', async () => {
    replies = [
        reply([{ name: 'Mabel', level: 'x' }, { name: 'Mina' }], [{ source: 'Night Oven', target: '밤의 화덕' }]),
        reply([{ name: 'mabel' }, { name: 'Theo' }, { name: 'Old' }], [{ source: 'night oven', target: '화덕' }, { source: 'Flour Hall', target: '밀가루 회관' }]),
    ];
    const found = await run(['one', 'two'], { cards: [{ name: 'Old', koName: '', aliases: '' }] });
    assert.deepEqual(found.cards.map(card => card.name), ['Mabel', 'Theo']);
    assert.deepEqual(found.words.map(word => word.source), ['Night Oven', 'Flour Hall']);
    assert.match(sent[1][1].content, /<known_people>[\s\S]*Mabel[\s\S]*<known_words>[\s\S]*Night Oven/);
});

test('scan keeps what it found when a later part fails, and fails when nothing was found', async () => {
    replies = [reply([{ name: 'Mabel' }]), new Error('down')];
    const found = await run(['one', 'two']);
    assert.equal(found.cards.length, 1);
    assert.match(found.failed, /down/);
    replies = [new Error('down')];
    await assert.rejects(run(['one']), /down/);
});

test('only the wanted kind is asked for and kept', async () => {
    replies = [reply([{ name: 'Mabel' }], [{ source: 'Oven', target: '화덕' }])];
    const found = await run(['one'], { want: { cards: false, words: true } });
    assert.equal(found.cards.length, 0);
    assert.equal(found.words.length, 1);
    assert.doesNotMatch(buildScan({ material: 'm', want: { cards: false, words: true }, target: 'Korean', self: 'Mina' })[0].content, /Voice notes/);
});

test('thoughts without an opening or a closing tag are never taken for the translation', () => {
    assert.equal(parseReply('so I think...</think>안녕하세요.').text, '안녕하세요.');
    assert.equal(parseReply('hm <translation>초안</translation></think><translation>완성</translation>').text, '완성');
    assert.deepEqual([parseReply('<think>still going').cut, parseReply('<think>still going').text], [true, '']);
    assert.equal(parseReply('İİİ<translation>글</translation>').text, '글');
});

test('prose between backticks is translated, code is not', () => {
    const prose = seal('He typed `I will be late, sorry` and `npm_test` and `a = b + c`.');
    assert.match(prose.text, /`I will be late, sorry`/);
    assert.deepEqual(prose.pieces, ['`npm_test`', '`a = b + c`']);
    const mixed = seal('`see you there {{user}} my dear`');
    assert.equal(unseal(mixed.text, mixed.pieces), '`see you there {{user}} my dear`');
});

test('braces before the JSON do not break it', () => {
    assert.deepEqual(parseJson('Notes on {{user}}:\n{"cards":[]}'), { cards: [] });
});

test('lorebooks of the character, the chat and everywhere are found once each', async () => {
    const before = globalThis.SillyTavern;
    const commands = { getcharbook: { callback: async () => '["Bakery","Guild"]' }, getglobalbooks: { callback: async () => '["Town","Guild"]' } };
    globalThis.SillyTavern = { getContext: () => ({ chatMetadata: { world_info: 'Tonight' }, SlashCommandParser: { commands } }) };
    assert.deepEqual(await bookNames('a.png', 'Bakery'), ['Bakery', 'Guild', 'Tonight', 'Town']);
    commands.getcharbook = undefined;
    commands.getglobalbooks.callback = async () => { throw new Error('no'); };
    assert.deepEqual(await bookNames('a.png', ''), ['Tonight']);
    globalThis.SillyTavern = before;
});

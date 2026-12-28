import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInstruction, writeInstruction } from '../src/analysis.js';
import { buildInstruction, buildTranslation } from '../src/prompt.js';
import { stiffness } from '../src/stiff.js';
import { parseReply, translate } from '../src/engine.js';
import { LANGUAGES } from '../src/language.js';

const base = { material: 'Mabel bakes.', known: '', current: '', wider: '', wish: '', source: '', target: 'Korean', self: 'Mina', chat: false, macro: true };
const both = job => buildInstruction({ ...base, ...job }).map(item => item.content).join('\n');

test('an instruction is asked for from any language into any language', () => {
    for (const name of Object.keys(LANGUAGES)) {
        assert.match(both({ source: name }), new RegExp(`replies are written in ${name.replace(/[()]/g, '\\$&')}\\.`));
        assert.ok(both({ target: name }).includes(`every suggested rendering in ${name}`));
    }
    assert.match(both({}), /It can be any language/);
});

test('the chat instruction leaves out what the character already has, and old decisions are kept', () => {
    assert.doesNotMatch(both({ wider: 'WIDE' }), /WIDE/);
    assert.match(both({ chat: true, wider: 'WIDE' }), /<character_instruction>\nWIDE/);
    assert.match(both({ current: 'OLD' }), /Keep every decision[\s\S]*<current_instruction>\nOLD/);
    assert.match(both({ wish: 'WISH' }), /<user_wish>\nWISH/);
    assert.match(both({ macro: false }), /everybody else by name/);
});

test('only a finished instruction counts', () => {
    assert.equal(parseInstruction('<think>x</think>Sure!\n<instruction>\n[제목]\n1. 말투\n</instruction>'), '[제목]\n1. 말투');
    assert.throws(() => parseInstruction('<instruction>\n[제목]'), /끊겼어요/);
    assert.throws(() => parseInstruction("I'm sorry, I can't."), /쓰지 않았어요/);
});

test('a cut-off instruction is asked for once more', async () => {
    const replies = ['<instruction>half', '<instruction>whole</instruction>'];
    const sent = [];
    globalThis.SillyTavern = { getContext: () => ({
        name1: 'Mina', extensionSettings: {}, characters: [{ avatar: 'a.png', name: 'Mabel', data: { description: '{{char}} bakes for {{user}}.' } }],
        chat: [{ name: 'Mabel', mes: '«Le pain est chaud.»' }, { name: 'Mina', mes: 'x', is_system: true }],
        generateRawData: async ({ prompt }) => { sent.push(prompt[1].content); return replies.shift(); }, extractMessageFromData: data => data,
    }) };
    const { material, known, self, ...job } = base;
    assert.equal(await writeInstruction({ ...job, avatar: 'a.png', count: 0, cards: [], words: [{ source: 'Night Oven', target: '밤의 화덕' }] }), 'whole');
    assert.equal(sent.length, 2);
    assert.match(sent[0], /Night Oven = 밤의 화덕[\s\S]*Mabel bakes for Mina\.[\s\S]*Le pain est chaud/);
});

const stiff = '그녀는 문을 열었다. 그녀의 손은 차가웠다. 당신은 그녀를 보았다. 그는 웃었다.';
const good = '문이 열렸다. 메이블의 손은 차가웠다. 미나가 그쪽을 보았다. 테오가 웃었다.';

test('a crowd of translated-sounding words is noticed, a few are not', () => {
    assert.ok(stiffness(stiff).includes('그녀'));
    assert.deepEqual(stiffness(good), []);
    assert.deepEqual(stiffness(`${stiff}${'빵집에는 고소한 냄새가 가득했다. '.repeat(40)}`), []);
    assert.deepEqual(stiffness('그녀는 갔다. 그녀는 왔다. 그녀의 빵. 그녀를 봤다.', '그녀라는 말을 살려 줘'), []);
    assert.deepEqual(stiffness('그녀석이 그가게에서 당신네 빵을 샀다. '.repeat(3)), []);
});

test('a stiff first translation is done again by itself, and the better one stays', async () => {
    const run = async replies => {
        const sent = [];
        const out = await translate({ source: 'She opened the door.', target: 'Korean', notes: true }, async messages => { sent.push(messages[1].content); return `<notes></notes><tries></tries><translation>${replies.shift()}</translation>`; });
        return { text: out.text, sent };
    };
    const twice = await run([stiff, good]);
    assert.equal(twice.text, good);
    assert.match(twice.sent[1], /reads like a translation/);
    assert.equal((await run([good])).sent.length, 1);
    assert.equal((await run([stiff, stiff])).text, stiff);
});

test('trying hard lines twice goes with the notes and never ends up in the text', () => {
    const system = extra => buildTranslation({ target: 'Korean', languages: ['ja'], source: 'x', ...extra })[0].content;
    assert.match(system({ notes: true }), /<tries>/);
    assert.doesNotMatch(system({ notes: false }), /<tries>|better wordings/);
    const read = parseReply('<notes>a || b\n<tries>a || 하나 || 둘</tries><translation>셋</translation>');
    assert.equal(read.text, '셋');
    assert.equal(read.notes.length, 1);
    assert.equal(parseReply('<tries>a || 하나').cut, true);
});

test('text to be added below the old instruction does not repeat it', () => {
    const add = both({ current: 'OLD', append: true });
    assert.match(add, /Write only what it lacks/);
    assert.doesNotMatch(add, /complete new version/);
});

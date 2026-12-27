import test from 'node:test';
import assert from 'node:assert/strict';
import { matchWords, mergeWords, missedWords, newWord, parseWords, spellings } from '../src/words.js';
import { translate } from '../src/engine.js';
import { staleReasons } from '../src/stale.js';

const oven = newWord({ source: 'Night Oven, the Oven', target: '밤의 화덕', kind: 'place', note: '밤에만 여는 빵집' });
const guild = newWord({ source: 'Flour Guild', target: '밀가루 조합' });
const names = (text, words = [oven, guild], reverse = false) => matchWords(text, words, reverse).map(word => word.meaning);

test('only words in the text are picked', () => {
    assert.deepEqual(names('She ran to the Night Oven.'), ['밤의 화덕']);
    assert.deepEqual(names('two flour guilds met'), ['밀가루 조합']);
    assert.deepEqual(names('The Night Ovenware shop'), []);
    assert.deepEqual(names(''), []);
});
test('own messages go back to the original word', () => {
    assert.deepEqual(names('밤의 화덕에서 보자', [oven, guild], true), ['Night Oven']);
    assert.deepEqual(names('한밤의 화덕', [oven], true), []);
});
test('chat words win and switched-off or unfinished words stay out', () => {
    const chat = newWord({ source: 'night oven', target: '야간 화덕' });
    assert.deepEqual(mergeWords([oven, guild], [chat]).map(word => word.target), ['야간 화덕', '밀가루 조합']);
    assert.deepEqual(mergeWords([{ ...oven, enabled: false }, newWord({ source: 'x' })], []), []);
});
test('drafts: known, doubled and broken entries are dropped', () => {
    const reply = '```json\n{"words":[{"source":"The Oven","target":"화덕"},{"source":"Rye Hill","target":"호밀 언덕","kind":"planet"},{"source":"rye hill","target":"b"},{"source":"","target":"c"},null]}\n```';
    assert.deepEqual(parseWords(reply, [oven]).map(word => [word.source, word.target, word.kind]), [['Rye Hill', '호밀 언덕', '']]);
    assert.deepEqual(parseWords('{"words":[]}', []), []);
    assert.throws(() => parseWords('sorry', []));
});
test('the word book reaches the model and overrides the dictionary', async () => {
    let sent;
    await translate({ source: 'Meet me at the Night Oven.', target: 'Korean', words: [oven, guild], dictionaries: ['Night Oven = 옛 이름'] }, async messages => {
        sent = messages[1].content;
        return '<translation>밤의 화덕에서 만나자.</translation>';
    });
    assert.match(sent, /Night Oven, the Oven = 밤의 화덕 \| place \| 밤에만 여는 빵집|Night Oven = 밤의 화덕 \| place \| 밤에만 여는 빵집/);
    assert.doesNotMatch(sent, /옛 이름|Flour Guild/);
});
test('a short name inside a longer one is not counted twice', () => {
    const short = newWord({ source: 'Oven', target: '오븐방' });
    const long = newWord({ source: 'Night Oven', target: '밤의 화덕' });
    assert.deepEqual(names('The Night Oven', [short, long]), ['밤의 화덕']);
    assert.deepEqual(names('The Night Oven and the Oven', [short, long]), ['오븐방', '밤의 화덕']);
});
test('a slip from the word book is sent back once, then reported', async () => {
    const job = { source: 'Meet me at the Night Oven.', target: 'Korean', words: [oven] };
    const run = async replies => {
        const sent = [];
        const result = await translate(job, async messages => { sent.push(messages[1].content); return `<translation>${replies[sent.length - 1]}</translation>`; });
        return { result, sent };
    };
    const good = await run(['밤의화덕에서 만나자, 알겠지?']);
    assert.equal(good.sent.length, 1);
    assert.deepEqual(good.result.missed, []);
    const fixed = await run(['야간 오븐에서 만나자, 알겠지?', '밤의 화덕에서 만나자, 알겠지?']);
    assert.match(fixed.sent[1], /fixed wording from the word book: Night Oven → 밤의 화덕/);
    assert.match(fixed.result.text, /밤의 화덕/);
    assert.deepEqual(fixed.result.missed, []);
    const never = await run(['야간 오븐에서 만나자, 알겠지?', '심야 오븐에서 만나자, 알겠지?']);
    assert.equal(never.sent.length, 2);
    assert.deepEqual(never.result.missed, ['Night Oven → 밤의 화덕']);
});

test('numbers with commas stay whole and English plurals in -ies are known', () => {
    assert.deepEqual(spellings('1,000 Blades, the Blades'), ['1,000 Blades', 'the Blades']);
    const city = newWord({ source: 'Rye City', target: '호밀시' });
    assert.equal(matchWords('three Rye Cities', [city]).length, 1);
    assert.deepEqual(missedWords('two rye cities', matchWords('호밀시 두 곳', [city], true)), []);
});

test('a forbidden word inside a fixed translation does not cause a second request', async () => {
    let calls = 0;
    const words = [newWord({ source: 'Night Oven', target: '밤의 화덕' })];
    const result = await translate({ source: 'Meet at the Night Oven tonight.', target: 'Korean', banned: ['화덕'], words }, async () => {
        calls++;
        return '<translation>오늘 밤 밤의 화덕에서 만나자.</translation>';
    });
    assert.equal(calls, 1);
    assert.deepEqual(result.leftover, []);
});

test('a word that is only in a tag does not make a translation old', () => {
    const words = [newWord({ source: 'Oven', target: '화덕' })];
    const look = source => staleReasons({ text: '안녕' }, { source, words, cards: [], speaker: 'Mabel', user: 'Baker' });
    assert.deepEqual(look('<div class="oven">Hello</div>'), []);
    assert.deepEqual(look('Hello from the oven'), ['Oven → 화덕']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { addMissing, applyBackup, countBackup, makeBackup, makeShare, readBackup, readShare } from '../src/backup.js';
import { characterScope, settings } from '../src/store.js';
import { newCard } from '../src/cards.js';
import { newWord } from '../src/words.js';

let extensionSettings = {};
globalThis.SillyTavern = { getContext: () => ({ extensionSettings }) };

function sample() {
    extensionSettings = {};
    Object.assign(settings(), { style: 'close', profile: 'secret-profile', helper: 'other-profile' });
    const scope = characterScope('mabel.png', true);
    scope.instruction = '짧게';
    scope.cards.push(newCard({ name: 'Mabel', level: '해요체', main: true }));
    scope.words.push(newWord({ source: 'Night Oven', target: '밤의 화덕' }));
    return makeBackup();
}

test('a backup survives a round trip and leaves the connection out', () => {
    const file = sample();
    assert.doesNotMatch(file, /secret-profile|other-profile/);
    extensionSettings = {};
    settings().profile = 'mine';
    const backup = readBackup(file);
    assert.deepEqual(countBackup(backup), { characters: 1, cards: 1, words: 1 });
    applyBackup(backup, true);
    assert.equal(settings().style, 'close');
    assert.equal(settings().profile, 'mine');
    const scope = characterScope('mabel.png');
    assert.deepEqual([scope.instruction, scope.cards[0].level, scope.cards[0].main, scope.words[0].target], ['짧게', '해요체', true, '밤의 화덕']);
});
test('adding keeps what is already there', () => {
    const backup = readBackup(sample());
    extensionSettings = {};
    const scope = characterScope('mabel.png', true);
    scope.instruction = '내 지시문';
    scope.cards.push(newCard({ name: 'mabel', level: '반말' }));
    applyBackup(backup, false);
    applyBackup(backup, false);
    assert.equal(settings().style, 'vivid');
    assert.deepEqual([scope.instruction, scope.cards.map(card => card.level), scope.words.length], ['내 지시문', ['반말'], 1]);
});
test('wrong and tampered files are refused or cleaned', () => {
    for (const text of ['', 'hello', '[]', '{"a":1}', '{"app":"naratmal-backup","version":2}']) assert.throws(() => readBackup(text));
    const { general, characters } = readBackup('{"app":"naratmal-backup","version":1,"settings":{"freedom":2,"maxTokens":9,"mascot":false,"footnotes":"<b>","enabled":"yes","evil":1},"common":{},"characters":{"__proto__":{"x":1},"a.png":{"cards":[null,{"name":""},{"name":"A","evil":1}],"words":"no","bot":{"origin":"<i>"}}}}');
    assert.deepEqual(general, { style: 'close', pony: 'off', maxTokens: 512 });
    assert.equal(characters.length, 1);
    assert.deepEqual([characters[0][1].cards.length, characters[0][1].cards[0].evil, characters[0][1].words, characters[0][1].bot.origin], [1, undefined, [], '']);
});

test('switches of older versions turn into the ones that replaced them', () => {
    const from = old => { extensionSettings = { naratmal: old }; const { style, review, pony, footnotes, footnoteMode } = settings(); return [style, review, pony, footnotes, footnoteMode]; };
    assert.deepEqual(from({ freedom: 3, humor: 'keep', punch: true, mascot: true, motion: false, footnotes: 'many', footnoteMode: 'off' }), ['natural', true, 'still', 'off', 'tap']);
    assert.deepEqual(from({ freedom: 1, humor: 'bold' }), ['close', false, 'move', 'few', 'tap']);
    assert.deepEqual(from({ freedom: 3 }), ['vivid', false, 'move', 'few', 'tap']);
    assert.ok(!('freedom' in extensionSettings.naratmal));
});

test('a shared notebook leaves out what is personal and only fills gaps', () => {
    const scope = characterScope('Shared.png', true);
    scope.cards.push(newCard({ name: 'Mabel', level: '해체' }), newCard({ name: '{{user}}', level: '반말' }));
    scope.words.push(newWord({ source: 'Night Oven', target: '밤의 화덕' }));
    scope.fixes.push({ before: '빵', after: '식빵' });
    const book = readShare(makeShare(scope));
    assert.deepEqual([book.cards.map(card => card.name), book.words.length, book.fixes], [['Mabel'], 1, []]);
    const mine = characterScope('Mine.png', true);
    mine.words.push(newWord({ source: 'Night Oven', target: '야간 화덕' }));
    addMissing(mine, book);
    assert.equal(mine.words[0].target, '야간 화덕');
    assert.deepEqual([mine.words.length, mine.cards.length], [1, 1]);
    assert.throws(() => readShare(makeBackup()), /서책 파일이 아니에요/);
    assert.throws(() => readBackup(makeShare(scope)), /백업 파일이 아니에요/);
});

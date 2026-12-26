import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBackup, countBackup, makeBackup, readBackup } from '../src/backup.js';
import { characterScope, settings } from '../src/store.js';
import { newCard } from '../src/cards.js';
import { newWord } from '../src/words.js';

let extensionSettings = {};
globalThis.SillyTavern = { getContext: () => ({ extensionSettings }) };

function sample() {
    extensionSettings = {};
    Object.assign(settings(), { freedom: 5, profile: 'secret-profile', helper: 'other-profile' });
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
    assert.equal(settings().freedom, 5);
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
    assert.equal(settings().freedom, 3);
    assert.deepEqual([scope.instruction, scope.cards.map(card => card.level), scope.words.length], ['내 지시문', ['반말'], 1]);
});
test('wrong and tampered files are refused or cleaned', () => {
    for (const text of ['', 'hello', '[]', '{"a":1}', '{"app":"naratmal-backup","version":2}']) assert.throws(() => readBackup(text));
    const { general, characters } = readBackup('{"app":"naratmal-backup","version":1,"settings":{"freedom":99,"footnotes":"<b>","enabled":"yes","evil":1},"characters":{"__proto__":{"x":1},"a.png":{"cards":[null,{"name":""},{"name":"A","evil":1}],"words":"no","bot":{"origin":"<i>"}}}}');
    assert.deepEqual(general, { freedom: 5 });
    assert.equal(characters.length, 1);
    assert.deepEqual([characters[0][1].cards.length, characters[0][1].cards[0].evil, characters[0][1].words, characters[0][1].bot.origin], [1, undefined, [], '']);
});

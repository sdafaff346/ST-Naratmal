import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRecords, adoptForeign, clearForeign, clearPast, countForeign, countPast, makeRecords, matchRecords, readRecords, wipeRecords } from '../src/records.js';
import { hash } from '../src/hash.js';
import { isUnwanted, removeTranslations, restoreTranslations, saveEdit, translateMessage, translated, untranslated } from '../src/messages.js';
import { newCard, useCharMacro, withNames } from '../src/cards.js';
import { languages } from '../src/store.js';

let chat = [];
let chatMetadata = {};
const extensionSettings = {};
globalThis.document = { querySelector: () => null };
globalThis.SillyTavern = { getContext: () => ({ chat, chatMetadata, extensionSettings, getCurrentChatId: () => 'bakery', saveChat: async () => {}, reloadCurrentChat: async () => {} }) };

const reply = (mes, extra = {}) => ({ name: 'Mabel', mes, extra, swipe_id: 0, swipes: [mes], swipe_info: [{ extra: structuredClone(extra) }] });
const mine = (mes, extra = {}) => ({ name: 'Baker', is_user: true, mes, extra });
const record = (mes, text, more = {}) => ({ naratmal: { direction: 'in', hash: hash(mes), text, footnotes: [], notes: [], view: 'translated', ...more } });

test('records move to a chat with the same text, whatever the order', async () => {
    chat = [reply('Warm bread.', record('Warm bread.', '따뜻한 빵.')), mine('Good morning.', record('Good morning.', '좋은 아침.', { direction: 'out' }))];
    const file = makeRecords();
    assert.equal(file.count, 2);
    chat = [mine('Good morning.'), reply('Something else.'), reply('Warm bread.')];
    const records = readRecords(file.text);
    assert.deepEqual(matchRecords(records), { all: 2, fresh: 2, taken: 0, unsure: 0 });
    assert.equal(await applyRecords(records, false), 2);
    assert.equal(chat[0].extra.display_text, '좋은 아침.');
    assert.equal(chat[2].extra.display_text, '따뜻한 빵.');
    assert.equal(chat[2].swipe_info[0].extra.display_text, '따뜻한 빵.');
    assert.equal(chat[1].extra.display_text, undefined);
});

test('a file also fits a chat that was wiped or never translated', async () => {
    chat = [mine('Good morning.', record('Good morning.', '좋은 아침.', { direction: 'out' }))];
    const file = readRecords(makeRecords().text);
    await wipeRecords();
    assert.equal(chat[0].mes, '좋은 아침.');
    assert.equal(await applyRecords(file, false), 1);
    assert.equal(chat[0].mes, 'Good morning.');
    assert.equal(chat[0].extra.display_text, '좋은 아침.');
});

test('replacing keeps the former translation as an earlier one', async () => {
    chat = [reply('Warm bread.', record('Warm bread.', '새 번역'))];
    const records = readRecords(makeRecords().text);
    chat = [reply('Warm bread.', record('Warm bread.', '옛 번역'))];
    assert.equal(await applyRecords(records, false), 0);
    assert.equal(await applyRecords(records, true), 1);
    assert.equal(chat[0].extra.naratmal.text, '새 번역');
    assert.deepEqual(chat[0].extra.naratmal.past.map(item => item.text), ['옛 번역']);
});

test('broken or foreign record files are refused', () => {
    assert.throws(() => readRecords('{'), /깨졌/);
    assert.throws(() => readRecords('{"app":"naratmal-backup"}'), /백업/);
    assert.throws(() => readRecords('null'), /아니에요/);
    assert.equal(readRecords('{"app":"naratmal-records","version":1,"records":[null,{"hash":"a","direction":"in","text":5}]}').size, 0);
});

test('translations of other extensions are cleared, ours and typed words stay', async () => {
    chat = [reply('Warm bread.', { display_text: '남의 번역', reasoning_display_text: '생각' }), reply('Cold tea.', { ...record('Cold tea.', '식은 차.'), display_text: '식은 차.' }), mine('Hello.', { display_text: '안녕.' })];
    chat[0].swipes.push('Fresh bread.');
    chat[0].swipe_info.push({ extra: { display_text: '다른 넘김' } });
    assert.deepEqual(countForeign(), { char: 1, user: 1 });
    await clearForeign(false);
    assert.deepEqual(chat[0].extra, {});
    assert.deepEqual(chat[0].swipe_info.map(info => info.extra), [{}, {}]);
    assert.equal(chat[1].extra.display_text, '식은 차.');
    assert.equal(chat[2].extra.display_text, '안녕.');
    await clearForeign(true);
    assert.equal(chat[2].extra.display_text, undefined);
});

test('adopted translations belong to us and a wipe gives typed words back', async () => {
    chat = [reply('Warm bread.', { display_text: '남의 번역' }), mine('Hello.', { display_text: '안녕.' })];
    assert.equal(await adoptForeign(), 2);
    assert.deepEqual(countForeign(), { char: 0, user: 0 });
    await wipeRecords();
    assert.equal(chat[0].mes, 'Warm bread.');
    assert.equal(chat[0].extra.display_text, undefined);
    assert.equal(chat[1].mes, '안녕.');
    assert.equal(makeRecords().count, 0);
});

test('bulk lists: replies, own messages, both', () => {
    chat = [reply('Warm bread.'), mine('빵이 아직 따뜻해?'), mine('Is it warm?'), mine('Hello.', { display_text: '안녕.' }), reply('이미 한국어예요.'), { ...reply('note'), is_system: true }];
    assert.deepEqual(untranslated('char').map(item => item.mes), ['Warm bread.']);
    assert.deepEqual(untranslated('user').map(item => item.mes), ['빵이 아직 따뜻해?', 'Is it warm?']);
    assert.equal(untranslated('all').length, 3);
});

test('each chat has its own languages', () => {
    chatMetadata = { naratmal: { language: { target: '', model: 'Japanese' } } };
    assert.deepEqual(languages(), { target: 'Korean', model: 'Japanese' });
    chatMetadata = {};
    assert.deepEqual(languages(), { target: 'Korean', model: 'American English' });
});

test('one-person bots use {{char}}, others keep names', () => {
    const [card] = useCharMacro([newCard({ name: 'Mabel', aliases: 'May', habits: '{{char}} teases {{user}}' })], 'Mabel');
    assert.equal(card.name, '{{char}}');
    const filled = withNames(card, 'Mabel', 'Baker');
    assert.equal(filled.name, 'Mabel');
    assert.equal(filled.habits, 'Mabel teases Baker');
});

test('chosen translations go, the original stays', async () => {
    const two = reply('Warm bread.', record('Warm bread.', '따뜻한 빵.'));
    two.swipes.push('Cold bread.');
    two.swipe_info.push({ extra: record('Cold bread.', '식은 빵.') });
    chat = [mine('Good morning.', record('Good morning.', '좋은 아침.', { direction: 'out' })), two, reply('Hot tea.', record('Hot tea.', '뜨거운 차.'))];
    assert.deepEqual(translated().map(message => message.mes), ['Hot tea.', 'Warm bread.', 'Good morning.']);
    assert.equal(await removeTranslations([chat[0], two]), 2);
    assert.equal(chat[0].mes, '좋은 아침.');
    assert.equal(two.mes, 'Warm bread.');
    assert.deepEqual([two.extra, two.swipe_info[0].extra], [{}, {}]);
    assert.equal(two.swipe_info[1].extra.naratmal.text, '식은 빵.');
    assert.equal(isUnwanted(two), true);
    assert.equal(chat[2].extra.naratmal.text, '뜨거운 차.');
    assert.equal(await removeTranslations([two]), 0);
});

test('a footnote whose number was deleted by hand goes away', async () => {
    extensionSettings.naratmal = { learn: false };
    chat = [reply('Rye and spelt.', record('Rye and spelt.', '호밀⟦n1⟧과 스펠트밀⟦n2⟧.', { footnotes: ['검은 빵에 써요.', '옛날 밀이에요.'] }))];
    await saveEdit(chat[0], '호밀과 스펠트밀⟦n2⟧.');
    assert.equal(chat[0].extra.naratmal.text, '호밀과 스펠트밀⟦n1⟧.');
    assert.deepEqual(chat[0].extra.naratmal.footnotes, ['옛날 밀이에요.']);
    assert.equal(chat[0].extra.naratmal.past[0].footnotes.length, 2);
    delete extensionSettings.naratmal;
});

test('a removed translation comes back, unless the text changed meanwhile', async () => {
    chat = [reply('Warm bread.', record('Warm bread.', '따뜻한 빵.')), mine('Good morning.', record('Good morning.', '좋은 아침.', { direction: 'out' })), reply('Cold tea.', record('Cold tea.', '식은 차.'))];
    const gone = [];
    assert.equal(await removeTranslations([...chat], gone), 3);
    assert.equal(chat[1].mes, '좋은 아침.');
    chat[2].mes = 'Hot tea.';
    assert.equal(await restoreTranslations(gone), 2);
    assert.equal(chat[0].extra.display_text, '따뜻한 빵.');
    assert.equal(isUnwanted(chat[0]), false);
    assert.equal(chat[1].mes, 'Good morning.');
    assert.equal(chat[1].extra.display_text, '좋은 아침.');
    assert.equal(chat[2].extra.naratmal, undefined);
});

test('earlier translations can be emptied alone', async () => {
    chat = [reply('Warm bread.', record('Warm bread.', '따뜻한 빵.', { past: [{ text: '더운 빵.' }, { text: '빵.' }] }))];
    assert.equal(countPast(), 2);
    await clearPast();
    assert.equal(countPast(), 0);
    assert.equal(chat[0].extra.display_text, '따뜻한 빵.');
    assert.deepEqual(chat[0].swipe_info[0].extra.naratmal.past, []);
});

test('own words changed by hand are translated again; a failure changes nothing', async () => {
    const context = SillyTavern.getContext;
    let answer = '<translation>Good evening.</translation>';
    const asked = [];
    SillyTavern.getContext = () => ({ ...context(), name1: 'Baker', characters: [], generateRaw: async ({ prompt }) => { asked.push(prompt[1].content); return answer; } });
    chat = [mine('Good morning.', record('Good morning.', '좋은 아침.', { direction: 'out' }))];
    assert.equal(await translateMessage(chat[0], { force: true, typed: '좋은 저녁이에요.' }), 'done');
    assert.match(asked[0], /좋은 저녁이에요/);
    assert.equal(chat[0].mes, 'Good evening.');
    assert.equal(chat[0].extra.display_text, '좋은 저녁이에요.');
    answer = '';
    const { error } = console;
    console.error = () => {};
    assert.equal(await translateMessage(chat[0], { force: true, typed: '잘 자요.' }), 'failed');
    console.error = error;
    assert.equal(chat[0].mes, 'Good evening.');
    assert.equal(chat[0].extra.display_text, '좋은 저녁이에요.');
    SillyTavern.getContext = context;
});

test('the spare model is asked when the usual one refuses', async () => {
    const context = SillyTavern.getContext;
    const used = [];
    extensionSettings.naratmal = { profile: 'a', spare: 'b' };
    SillyTavern.getContext = () => ({ ...context(), name1: 'Baker', characters: [], ConnectionManagerRequestService: {
        getSupportedProfiles: () => [{ id: 'a' }, { id: 'b' }],
        sendRequest: async id => { used.push(id); return { content: id === 'a' ? '죄송하지만 번역해 드릴 수 없어요.' : '<translation>빵이 다 탔다고 소리쳤다.</translation>' }; },
    } });
    chat = [reply('She shouted that the bread was burnt.')];
    assert.equal(await translateMessage(chat[0], { force: true }), 'done');
    assert.deepEqual(used, ['a', 'a', 'b']);
    assert.equal(chat[0].extra.display_text, '빵이 다 탔다고 소리쳤다.');
    delete extensionSettings.naratmal;
    SillyTavern.getContext = context;
});

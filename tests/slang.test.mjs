import test from 'node:test';
import assert from 'node:assert/strict';
import { matchWords, missedWords, newWord, parseLines, describeWord, placeOf } from '../src/words.js';
import { matchHints } from '../src/lexicon.js';
import { finerLanguage } from '../src/language.js';
import { parseMeaning, scan } from '../src/analysis.js';
import { buildScan, buildTranslation } from '../src/prompt.js';
import { translate } from '../src/engine.js';
import { hash } from '../src/hash.js';
import { recordOf, retakePart, translateAll } from '../src/messages.js';

const slang = (source, target, note = '') => newWord({ source, target, note, kind: 'slang' });
const finds = (text, word) => matchWords(text, [word]).length > 0;

test('slang is found in its other forms, names are not stretched', () => {
    for (const text of ['She slayed.', 'slaying it', "slayin' again", 'Slay!']) assert.ok(finds(text, slang('slay', '찢었다')), text);
    for (const text of ['He is capping.', 'no caps', 'capped']) assert.ok(finds(text, slang('cap', '구라')), text);
    assert.ok(!finds('The capital and a captain.', slang('cap', '구라')));
    assert.ok(finds('와 진짜 킹받네', slang('킹받다', 'so annoying')));
    assert.ok(!finds('He is ovening.', newWord({ source: 'Oven', target: '화덕' })));
});

test('slang is offered as a choice and never counted as missed; a name still is', () => {
    const words = matchWords('Night Oven slays', [slang('slay', '찢었다, 미쳤다', '칭찬'), newWord({ source: 'Night Oven', target: '밤의 화덕' })]);
    assert.deepEqual(missedWords('빵집이 끝내준다', words), ['night oven → 밤의 화덕'.replace('night oven', words.find(word => word.kind !== 'slang').names[0])]);
    const user = buildTranslation({ source: 'x', target: 'Korean', words, languages: ['en'], hints: [], banned: [] }).at(-1).content;
    assert.match(user, /<slang_book>[\s\S]*slay = 찢었다 \/ 미쳤다 \| 칭찬[\s\S]*<\/slang_book>/);
    assert.match(user, /<word_book>[\s\S]*Night Oven = 밤의 화덕[\s\S]*<\/word_book>/);
    assert.doesNotMatch(user.match(/<word_book>[\s\S]*<\/word_book>/)[0], /찢었다/);
    assert.equal(describeWord(words.find(word => word.kind === 'slang')), 'slay = 찢었다 / 미쳤다 | 칭찬');
});

test('the user\'s own entry replaces the built-in hint', async () => {
    let sent = '';
    await translate({ source: 'No cap, it slaps.', target: 'Korean', words: [slang('no cap', '찐으로')] }, async messages => { sent = messages.at(-1).content; return '<translation>찐으로 끝내줘.</translation>'; });
    assert.match(sent, /no cap = 찐으로/i);
    assert.doesNotMatch(sent, /honestly, not lying/);
    assert.match(sent, /excellent/);
});

test('a pasted list is read whatever sign it uses', () => {
    const { words, bad } = parseLines('- Night Oven = 밤의 화덕 | 빵집\n2. rizz -> 플러팅 실력\n社死\t사회적 사망\n\njust a line', 'slang');
    assert.deepEqual(words.map(word => [word.source, word.target, word.note, word.kind]), [['Night Oven', '밤의 화덕', '빵집', 'slang'], ['rizz', '플러팅 실력', '', 'slang'], ['社死', '사회적 사망', '', 'slang']]);
    assert.equal(bad, 1);
});

test('hints exist beyond the big four and need the right language', () => {
    const terms = (text, codes) => matchHints(text, codes).map(([term]) => term);
    assert.ok(terms('Ce type est chelou.', ['fr']).includes('chelou'));
    assert.ok(terms('Это полный кринж!', ['ru']).includes('кринж'));
    assert.ok(terms('ฉันงอนแล้วนะ', ['th']).includes('งอน'));
    assert.ok(!terms('Он блинчик съел', ['ru']).includes('блин'));
    assert.deepEqual(terms('Ce type est chelou.', ['en']), []);
    assert.deepEqual(finerLanguage('Это полный кринж, правда?'), ['ru']);
    assert.deepEqual(finerLanguage('The bread is still warm and she is here.'), []);
});

test('an answer about a word is read, an empty one is refused', () => {
    const found = parseMeaning('{"meaning":"끝내준다는 뜻","tone":"젊은 말투","kind":"slang","options":[{"target":"찢었다","feel":"칭찬"},"미쳤다",{"target":""}],"forms":["slayed",3]}');
    assert.deepEqual(found.options, [{ target: '찢었다', feel: '칭찬' }, { target: '미쳤다', feel: '' }]);
    assert.equal(found.kind, 'slang');
    assert.throws(() => parseMeaning('{"meaning":"?","options":[]}'), /찾지 못했어요/);
});

test('slang can be collected alone or left out', async () => {
    const prompt = want => buildScan({ material: 'm', want, target: 'Korean', self: 'Mina' })[0].content;
    assert.match(prompt({ slang: true }), /Slang/);
    assert.match(prompt({ slang: true }), /"words"/);
    assert.doesNotMatch(prompt({ words: true }), /always with kind "slang"/);
});

function host(chat, answer, settings = {}) {
    const sent = [];
    const context = {
        chat, chatMetadata: {}, characters: [], groups: [], name1: 'Mina', eventSource: { emit() {} }, eventTypes: {}, powerUserSettings: {},
        extensionSettings: { naratmal: { profile: '', ...settings } }, getCurrentChatId: () => 'c1', saveChat: async () => {}, updateMessageBlock() {},
        generateRawData: async request => { sent.push(JSON.stringify(request)); return answer(sent.length); }, extractMessageFromData: data => data,
    };
    globalThis.SillyTavern = { getContext: () => context };
    globalThis.document = { querySelector: () => null, body: {} };
    globalThis.toastr = { info() {}, warning() {}, error() {}, success() {} };
    return sent;
}
const LOAVES = 'One loaf.\n\nTwo loaves.\n\nThree loaves.';
const three = () => ({ mes: LOAVES, name: 'Mabel', is_user: false, extra: { display_text: 'x', naratmal: { text: '빵 하나.⟦n1⟧\n\n빵 둘.\n\n빵 셋.', hash: hash(LOAVES), direction: 'in', footnotes: ['첫 주석'], notes: [], view: 'translated' } } });

test('one paragraph is redone, the others and their notes stay', async () => {
    const message = three();
    const sent = host([message], () => '<translation>빵이\n\n두 덩이야.⟦n1⟧</translation><footnotes>1 || 새 주석</footnotes>', { footnotes: 'needed' });
    assert.equal(await retakePart(message, 1, '더 반말로'), 'done');
    const record = recordOf(message);
    assert.equal(record.text, '빵 하나.⟦n1⟧\n\n빵이\n두 덩이야.⟦n2⟧\n\n빵 셋.');
    assert.deepEqual(record.footnotes, ['첫 주석', '새 주석']);
    assert.match(sent[0], /더 반말로/);
    assert.match(sent[0], /빵 둘\./);
    assert.equal(record.past.at(-1)?.text ?? record.past[0].text, '빵 하나.⟦n1⟧\n\n빵 둘.\n\n빵 셋.');
});

test('a paragraph is left alone when the translation changed meanwhile', async () => {
    const message = three();
    host([message], () => { message.extra.naratmal.text = '손댄 글'; return '<translation>빵 두 덩이.</translation>'; });
    assert.equal(await retakePart(message, 1, ''), 'moved');
    assert.equal(recordOf(message).text, '손댄 글');
});

test('a paragraph survives the chat being drawn again', async () => {
    const message = three();
    host([message], () => { const context = globalThis.SillyTavern.getContext(); context.chat = structuredClone(context.chat); return '<translation>빵 두 덩이야.</translation>'; });
    assert.equal(await retakePart(message, 1, ''), 'done');
    assert.match(globalThis.SillyTavern.getContext().chat[0].extra.naratmal.text, /빵 두 덩이야/);
});

test('only the newest ones are translated when a number is given', async () => {
    const chat = Array.from({ length: 6 }, (_, index) => ({ mes: `Loaf number ${index} is warm.`, name: 'Mabel', is_user: false, extra: {} }));
    host(chat, () => '<translation>빵이 따뜻하다.</translation>');
    await translateAll('char', () => {}, 2);
    assert.deepEqual(chat.map(message => Boolean(message.extra.naratmal)), [false, false, false, false, true, true]);
});

test('slang is not found inside words that only look like its forms', () => {
    for (const [text, word] of [['He wears long capes.', 'cap'], ['a caped man', 'cap'], ['I hoped so', 'hop'], ['Robin came', 'rob'], ['highly rated', 'rat']]) assert.ok(!finds(text, slang(word, 'x')), text);
    assert.ok(!finds('He wears capes.', newWord({ source: 'Cap', target: '모자' })));
    for (const [text, word] of [['two foxes', 'Fox'], ['the Heroes', 'Hero']]) assert.ok(finds(text, newWord({ source: word, target: 'x' })), text);
});

test('the verb of an expression bends, and so do Korean stems', () => {
    for (const text of ["talkin' trash again", 'She talked trash.']) assert.ok(finds(text, slang('talk trash', '깐족대다')), text);
    for (const [text, word] of [['진짜 빡친다', '빡치다'], ['빡쳤어', '빡치다'], ['오졌다', '오지다'], ['폭망했어', '폭망하다'], ['킹받아', '킹받다']]) assert.ok(matchWords(text, [slang('x', word)], true).length, text);
    assert.ok(!matchWords('치킨 먹자', [slang('x', '빡치다')], true).length);
});

test('an example sentence is looked up by the whole word', () => {
    assert.equal(placeOf('An escape plan. No cap.', 'cap'), 19);
    assert.equal(placeOf('An escape plan.', 'cap'), -1);
});

test('an offer without a wording is left out', () => {
    const found = parseMeaning('{"meaning":"m","kind":"Slang","options":[{"feel":"x"},null,{"target":"찢었다"}]}');
    assert.deepEqual(found.options, [{ target: '찢었다', feel: '' }]);
    assert.equal(found.kind, 'slang');
});

test('code inside a paragraph that is redone keeps its blank lines', async () => {
    const mes = 'One loaf.\n\n```\na\n\nb\n```\nTwo loaves.\n\nThree.';
    const message = { mes, name: 'Mabel', is_user: false, extra: { naratmal: { text: '하나.\n\n```\na\n\nb\n```\n둘.\n\n셋.', hash: hash(mes), direction: 'in', footnotes: [], notes: [], view: 'translated' } } };
    host([message], () => '<translation>⟦0⟧\n빵이\n\n두 덩이야.</translation>');
    assert.equal(await retakePart(message, 1, ''), 'done');
    assert.equal(recordOf(message).text, '하나.\n\n```\na\n\nb\n```\n빵이\n두 덩이야.\n\n셋.');
});

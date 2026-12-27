import test from 'node:test';
import assert from 'node:assert/strict';
import { missingSeals, seal, unseal } from '../src/seal.js';
import { detectLanguages, isAlready, languageCode, looksUntranslated } from '../src/language.js';
import { matchHints, matchUserTerms, parseDictionary } from '../src/lexicon.js';
import { mergeCards, newCard, parseAnalysis, pickCards } from '../src/cards.js';
import { findBanned, parseBanned } from '../src/banned.js';
import { parseReply, splitText, translate } from '../src/engine.js';
import { buildTranslation } from '../src/prompt.js';

const reply = text => `<notes></notes><translation>${text}</translation>`;
const job = (source, extra = {}) => ({ source, target: 'Korean', notes: true, ...extra });

test('protected pieces survive a round trip', () => {
    const source = 'Hi {{user}} <b class="x">bold</b>\n```html\n<body>{{x}}</body>\n```\n![a](b.png) https://a.b/c?d=1 `code` ⟦3⟧ <style>p{}</style> <img src="q">';
    const { text, pieces } = seal(source);
    assert.ok(!/[<`{]/.test(text), text);
    assert.equal(unseal(text, pieces), source);
});
test('unclosed code fence and custom tags are protected', () => {
    assert.equal(seal('a\n```js\nlet x').text, 'a\n⟦0⟧');
    assert.equal(seal('a <status>HP 3</status> b', ['status']).text, 'a ⟦0⟧ b');
    const both = seal('<status>x</status> <style>y</style> z', ['status']);
    assert.equal(unseal(both.text, both.pieces), '<status>x</status> <style>y</style> z');
});
test('comparison signs are left alone', () => assert.equal(seal('I <3 you, 1 < 2 > 0').pieces.length, 0));
test('lost and doubled markers are repaired', () => {
    const { pieces } = seal('a {{x}} b {{y}} c');
    assert.deepEqual(missingSeals('⟦0⟧', pieces), [1]);
    assert.equal(unseal('가 ⟦0⟧ 나 ⟦0⟧', pieces).replace(/\s+/g, ''), '가{{x}}{{y}}나');
});
test('language detection', () => {
    assert.deepEqual(detectLanguages('She looked at him and said nothing.'), ['en']);
    assert.deepEqual(detectLanguages('俺はお前を待ってたんだぜ。'), ['ja']);
    assert.deepEqual(detectLanguages('他什么也没说，转身就走了。'), ['zh']);
    assert.deepEqual(detectLanguages('오늘은 빵집이 쉬는 날이야.'), ['ko']);
    assert.deepEqual(detectLanguages('Je ne sais pas où il est allé hier soir.'), ['other']);
    assert.deepEqual(detectLanguages('Я не знаю, где он сейчас.'), ['other']);
    assert.deepEqual(detectLanguages('لا أعرف أين هو الآن'), ['other']);
    assert.ok(detectLanguages('She smiled and said to the baker, 「おはようございます、今日もいい天気ですね」').includes('ja'));
    assert.deepEqual(detectLanguages('... 123'), []);
    assert.equal(languageCode('한국어'), 'ko');
    assert.equal(languageCode('American English'), 'en');
    assert.equal(languageCode('French'), 'fr');
    assert.equal(isAlready('이미 한국어로 쓴 글이야.', 'ko'), true);
    assert.equal(looksUntranslated('I cannot help with that request.', 'ko'), true);
});
test('hints match words, not fragments', () => {
    assert.deepEqual(matchHints('No cap, that bread slaps.', ['en']).map(x => x[0]).sort(), ['no cap', 'slaps']);
    assert.equal(matchHints('The capital is far. Alphabet soup.', ['en']).length, 0);
    assert.equal(matchHints('他真是社死了', ['zh'])[0][0], '社死');
});
test('user dictionary: later scope wins', () => {
    assert.deepEqual(parseDictionary('a = b\nnope\n= x\nc='), [['a', 'b']]);
    assert.deepEqual(matchUserTerms('The Night Oven opens', ['night oven = 밤오븐', 'Night Oven = 밤의 화덕']), [['Night Oven', '밤의 화덕']]);
});
test('cards: chat replaces character, scene picks people', () => {
    const ann = newCard({ name: 'Ann', koName: '앤', main: true });
    const bob = newCard({ name: 'Bob' });
    const chatAnn = newCard({ name: 'ann', level: '해요체' });
    assert.deepEqual(mergeCards([ann, bob], [chatAnn]).map(c => c.level), ['해요체', '']);
    assert.deepEqual(pickCards([ann, bob], { source: 'Bob laughs.' }).map(c => c.name), ['Bob', 'Ann']);
    assert.deepEqual(pickCards([newCard({ name: 'Al' })], { source: 'Always', single: true }).length, 1);
    assert.deepEqual(pickCards([bob, newCard({ name: 'Al' })], { source: 'Bob, always.' }).map(c => c.name), ['Bob']);
});
test('analysis reply is parsed and bad replies explained', () => {
    const data = parseAnalysis('```json\n{"origin":"fan","work":"W","type":"rpg","cards":[{"name":"A","examples":["x","y"]},{"name":""}]}\n```');
    assert.equal(data.cards.length, 1);
    assert.equal(data.cards[0].check, true);
    assert.equal(data.cards[0].examples, 'x\ny');
    assert.throws(() => parseAnalysis('sorry'));
    assert.throws(() => parseAnalysis('{"cards":[{"name":"A"}'));
});
test('banned words merge and match', () => {
    const words = parseBanned(['그녀\n당신', '당신, 결코', undefined]);
    assert.deepEqual(words, ['그녀', '당신', '결코']);
    assert.deepEqual(findBanned('그녀는 웃었다', words), ['그녀']);
});
test('reply parsing', () => {
    const parsed = parseReply('<think>x</think><notes>\n- no cap || 진짜로 || 진심\n520 || 사랑해\n</notes>\n<translation>안녕</translation>');
    assert.equal(parsed.text, '안녕');
    assert.deepEqual(parsed.notes.map(n => n.source), ['no cap', '520']);
    assert.equal(parseReply('그냥 번역').text, '그냥 번역');
    assert.equal(parseReply('<translation>끊긴').cut, true);
    assert.equal(parseReply('').cut, true);
    assert.equal(parseReply('<notes>\n- no cap || 진').cut, true);
    assert.equal(parseReply('<translation>초안</translation> 다시 <translation>완성</translation>').text, '완성');
});
test('translate restores protected parts', async () => {
    const out = await translate(job('Hello {{user}}, the oven is on.'), async () => reply('안녕 ⟦0⟧, 오븐 켜 뒀어.'));
    assert.equal(out.text, '안녕 {{user}}, 오븐 켜 뒀어.');
});
test('banned word causes exactly one retry, leftover is reported', async () => {
    let calls = 0;
    const fixed = await translate(job('She smiled at the baker.', { banned: ['그녀'] }), async messages => {
        calls++;
        if (calls === 2) assert.match(messages[1].content, /forbidden words: 그녀/);
        return reply(calls === 1 ? '그녀는 제빵사에게 웃었다.' : '제빵사에게 웃어 보였다.');
    });
    assert.equal(calls, 2);
    assert.deepEqual(fixed.leftover, []);
    const stuck = await translate(job('She smiled at the baker.', { banned: ['그녀'] }), async () => reply('그녀는 제빵사에게 웃었다.'));
    assert.deepEqual(stuck.leftover, ['그녀']);
});
test('failed retry keeps the usable first attempt', async () => {
    let calls = 0;
    const out = await translate(job('She smiled at the baker.', { banned: ['그녀'] }), async () => {
        if (++calls === 2) throw Object.assign(new Error('500'), { request: true });
        return reply('그녀는 제빵사에게 웃었다.');
    });
    assert.match(out.text, /그녀/);
});
test('refusal is an error, connection failure is not repeated', async () => {
    await assert.rejects(translate(job('A long day at the bakery.'), async () => 'I cannot help with that request, sorry.'), /거절/);
    let calls = 0;
    await assert.rejects(translate(job('A long day.'), async () => { calls++; throw Object.assign(new Error('down'), { request: true }); }), /down/);
    assert.equal(calls, 1);
});
test('review is used only when it passes checks', async () => {
    const run = async second => {
        let calls = 0;
        return (await translate(job('Hello {{user}}, the oven is on now.', { review: true }), async () => reply(++calls === 1 ? '안녕 ⟦0⟧, 오븐이 켜져 있다.' : second))).text;
    };
    assert.equal(await run('안녕 ⟦0⟧, 오븐 켜 뒀어.'), '안녕 {{user}}, 오븐 켜 뒀어.');
    assert.equal(await run('안녕, 오븐 켜 뒀어.'), '안녕 {{user}}, 오븐이 켜져 있다.');
});
test('code-only messages make no request', async () => {
    const out = await translate(job('```\ncode here\n```'), async () => assert.fail('called'));
    assert.equal(out.nothing, true);
});
test('long text is split and joined without losing breaks', async () => {
    const text = Array.from({ length: 300 }, (_, i) => `Paragraph ${i} about bread and butter.`).join('\n\n');
    assert.equal(splitText(text, 1000).join(''), text);
    let calls = 0;
    const out = await translate(job(text), async messages => { calls++; return reply(messages[1].content.match(/<source>\n([\s\S]*)\n<\/source>/)[1].replace(/Paragraph (\d+).*/g, '빵과 버터 이야기 $1')); });
    assert.ok(calls > 1);
    assert.equal(out.text.split('\n\n').length, 300);
});
test('prompt carries scope order, languages and cards', () => {
    const [system, user] = buildTranslation({ target: 'Korean', languages: ['en', 'ja'], source: 'x', notes: true, instructions: { common: 'A', character: 'B', chat: 'C' }, profile: { origin: 'fan', work: 'W', type: 'rpg' }, cards: [newCard({ name: 'Ann', level: '해체' })] });
    assert.match(system.content, /Korean style/);
    assert.match(system.content, /Reading English/);
    assert.match(system.content, /Reading Japanese/);
    assert.doesNotMatch(system.content, /Reading Chinese/);
    assert.match(user.content, /\[common\]\nA\n\n\[character\]\nB\n\n\[chat\]\nC/);
    assert.match(user.content, /existing work: W/);
    assert.match(user.content, /Speech level: 해체/);
});
test('text already in the language of the AI is known in more languages', () => {
    const lines = {
        French: 'Je ne sais pas si le pain est encore chaud, mais tu peux entrer avec nous.',
        German: 'Ich weiß nicht, ob das Brot noch warm ist, aber du kannst mit uns kommen.',
        'Spanish (Spain)': 'No sé si el pan está caliente, pero puedes entrar con nosotros en la tienda.',
        'Brazilian Portuguese': 'Eu não sei se o pão está quente, mas você pode entrar com a minha irmã.',
        Italian: 'Non so se il pane è ancora caldo, ma tu puoi entrare con mio fratello.',
        Indonesian: 'Saya tidak tahu apakah roti ini masih hangat, tapi kamu bisa masuk dengan aku.',
        Russian: 'Я не знаю, тёплый ли ещё хлеб, но ты можешь войти.',
        Vietnamese: 'Tôi không biết bánh mì còn nóng không, nhưng bạn có thể vào.',
        Thai: 'ฉันไม่รู้ว่าขนมปังยังอุ่นอยู่ไหม แต่คุณเข้ามาได้',
    };
    for (const [name, line] of Object.entries(lines)) {
        for (const other of Object.keys(lines)) assert.equal(isAlready(line, languageCode(other)), other === name, `${name} as ${other}`);
        assert.equal(isAlready('The bread is still warm and you can come in with us.', languageCode(name)), false, name);
        assert.equal(isAlready('빵은 아직 따뜻해.', languageCode(name)), false, name);
    }
});

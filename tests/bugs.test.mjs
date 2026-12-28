import test from 'node:test';
import assert from 'node:assert/strict';
import { translate } from '../src/engine.js';
import { pack } from '../src/analysis.js';
import { stiffness } from '../src/stiff.js';
import { isAlready } from '../src/language.js';
import { parseAnalysis } from '../src/cards.js';
import { translateAll, translateMessage, translateOwn, untranslated } from '../src/messages.js';

const wrap = text => `<notes></notes><translation>${text}</translation>`;
const run = async (job, replies) => {
    const queue = [...replies];
    return translate({ target: 'Korean', notes: true, ...job }, async () => wrap(queue.shift()));
};

test('a retry that lost a picture never beats a whole translation with a small fault', async () => {
    const source = 'Mabel put the bread down. <img src="a.png"> "Eat," she said.';
    const whole = '메이블이 젠장 빵을 내려놓았다. ⟦0⟧ "먹어."';
    const broken = '메이블이 빵을 내려놓았다. "먹어."';
    assert.match((await run({ source, banned: ['젠장'] }, [whole, broken])).text, /젠장/);
    assert.match((await run({ source, banned: ['젠장'] }, [broken, whole])).text, /젠장/);
});

test('one request keeps the newest chat, not the oldest', () => {
    const lines = Array.from({ length: 40 }, (_, index) => `line ${index} ${'x'.repeat(100)}`);
    const { parts } = pack('c'.repeat(1500), lines, { part: 2500, most: 1 });
    assert.equal(parts.length, 1);
    assert.match(parts[0], /line 39 /);
    assert.doesNotMatch(parts[0], /line 0 /);
});

test('an instruction that forbids a word does not switch its check off', () => {
    const text = '그녀는 갔다. 그녀는 왔다. 그녀의 빵. 그녀를 봤다.';
    assert.deepEqual(stiffness(text, '- ‘그녀’ 대신 이름을 쓴다.'), ['그녀']);
    assert.deepEqual(stiffness(text, '- 메이블은 그녀라고 부른다.'), []);
});

test('a short French line is not taken for English', () => {
    assert.equal(isAlready('Je suis avec la', 'en'), false);
    assert.equal(isAlready('Get in here', 'en'), true);
    assert.equal(isAlready('No.', 'en'), true);
});

test('drafts inside the thoughts of a model are not read as its answer', () => {
    assert.equal(parseAnalysis('<reasoning>{"cards":[]} hmm</reasoning>{"cards":[{"name":"Mabel"}]}').cards[0].name, 'Mabel');
});

function host(chat, answer, settings = {}) {
    let calls = 0;
    const context = {
        chat, chatMetadata: {}, characters: [], groups: [], name1: 'Mina', eventSource: { emit() {} }, eventTypes: {}, powerUserSettings: {},
        extensionSettings: { naratmal: { profile: '', ...settings } },
        getCurrentChatId: () => 'c1', saveChat: async () => {}, updateMessageBlock() {},
        generateRawData: async () => { calls++; return answer(context, calls); }, extractMessageFromData: data => data,
    };
    globalThis.SillyTavern = { getContext: () => context };
    globalThis.document = { querySelector: () => null, body: {} };
    globalThis.toastr = { info() {}, warning() {}, error() {}, success() {} };
    return { context, calls: () => calls };
}
const reload = context => { context.chat = structuredClone(context.chat); };
const message = (mes, extra = {}) => ({ name: 'Mabel', mes, send_date: mes.length, extra: {}, ...extra });

test('a chat that is drawn again while the model works does not lose the translation', async () => {
    const one = host([message('The bread is still warm today.')], context => { reload(context); return wrap('빵이 아직 따뜻하다.'); });
    assert.equal(await translateMessage(one.context.chat[0]), 'done');
    assert.equal(one.context.chat[0].extra.naratmal?.text, '빵이 아직 따뜻하다.');
    const own = host([message('빵 하나만 주세요, 제발요.', { is_user: true })], context => { reload(context); return wrap('One loaf, please.'); });
    assert.equal(await translateOwn(own.context.chat[0]), 'done');
    assert.equal(own.context.chat[0].mes, 'One loaf, please.');
    const many = host([message('The bread is still warm.'), message('The oven is hot again.')], (context, call) => { if (call === 1) reload(context); return wrap('빵집은 오늘도 바쁘다.'); });
    assert.equal((await translateAll('char', () => {})).done, 2);
});

test('text that stands only in a tag to be left alone is not waiting for a translation', () => {
    host([message('빵이 구워졌다. <status>The oven is hot and the bread is ready now</status>')], () => '', { skipTags: 'status' });
    assert.equal(untranslated().length, 0);
});

test('a message that is being translated is not started a second time by the list', async () => {
    const one = host([message('The bread is still warm.')], async () => { await new Promise(done => setTimeout(done, 20)); return wrap('빵이 아직 따뜻하다.'); });
    const first = translateMessage(one.context.chat[0]);
    await translateAll('char', () => {});
    assert.equal(await first, 'done');
    assert.equal(one.calls(), 1);
});

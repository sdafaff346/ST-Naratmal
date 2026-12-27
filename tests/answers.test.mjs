import test from 'node:test';
import assert from 'node:assert/strict';
import { loops, translate, untouchedLines } from '../src/engine.js';
import { corrections, mergeLevels, parseScene, rewrittenLines } from '../src/memory.js';
import { buildReview, buildTranslation } from '../src/prompt.js';
import { findBanned } from '../src/banned.js';
import { describeCard, newCard } from '../src/cards.js';
import { matchHints } from '../src/lexicon.js';
import { resolveScopes } from '../src/store.js';
import { looksUntranslated } from '../src/language.js';

const full = text => `<translation>${text}</translation>`;
const job = (source, extra = {}) => ({ source, target: 'Korean', notes: true, ...extra });

test('a cut-off answer is asked for again with more room', async () => {
    const asked = [];
    const out = await translate(job('The oven is on. Come in, the bread is ready.'), async (_, options) => {
        asked.push(Boolean(options?.longer));
        return options?.longer ? full('오븐 켜 뒀어. 들어와, 빵 다 됐어.') : '<notes></notes><translation>오븐 켜';
    });
    assert.deepEqual(asked, [false, true]);
    assert.equal(out.text, '오븐 켜 뒀어. 들어와, 빵 다 됐어.');
});
test('an empty answer gets the same second chance, then a clear reason', async () => {
    let calls = 0;
    await assert.rejects(translate(job('Hello there, baker.'), async () => { calls++; return ''; }), /빈 답/);
    assert.equal(calls, 2);
});
test('a forgotten closing tag costs nothing', async () => {
    let calls = 0;
    const out = await translate(job('The oven is on.'), async () => { calls++; return '<translation>오븐이 켜져 있어.'; });
    assert.equal(calls, 1);
    assert.equal(out.text, '오븐이 켜져 있어.');
});
test('a passage that never fits is halved and joined in order', async () => {
    const source = Array.from({ length: 8 }, (_, i) => `Line ${i} about bread.`).join('\n\n');
    const out = await translate(job(source, { notes: true, scene: true }), async (messages, options) => {
        if (options?.longer) throw Object.assign(new Error('max_tokens too large'), { request: true });
        const lines = messages[1].content.match(/<source>\n([\s\S]*)\n<\/source>/)[1].split('\n').filter(Boolean);
        return lines.length > 3 ? '<translation>빵' : full(lines.map(line => `빵 이야기 ${line.match(/\d/)[0]}번째 줄.`).join('\n\n'));
    });
    assert.equal(out.text, Array.from({ length: 8 }, (_, i) => `빵 이야기 ${i}번째 줄.`).join('\n\n'));
});
test('cancelling during the longer try stops everything', async () => {
    let calls = 0;
    await assert.rejects(translate(job('Hello there, baker.'), async (_, options) => {
        calls++;
        if (options?.longer) throw Object.assign(new Error('취소'), { name: 'AbortError' });
        return '<translation>안';
    }), { name: 'AbortError' });
    assert.equal(calls, 2);
});
test('loops and copied lines are noticed, faithful repetition is not', () => {
    assert.equal(loops('빵이 구워지고 있었다 그리고 '.repeat(8), 'Bread was baking.'), true);
    assert.equal(loops('하하하하하하하하하하하하', 'hahahahahahahaha'), false);
    const song = 'Turn the bread around, my dear. ';
    assert.equal(loops(song.repeat(6), song.repeat(6)), false);
    const line = 'The baker walked slowly across the empty market square at dawn.';
    assert.equal(untouchedLines(`안녕.\n${line}`, `Hi.\n${line}`, 'ko').length, 1);
    assert.equal(untouchedLines('Night Oven', 'Night Oven', 'ko').length, 0);
});
test('changed numbers are sent back in games only', async () => {
    const run = async type => {
        let calls = 0;
        await translate(job('You lose 1,250 gold and 30 HP.', { profile: { type } }), async () => full(++calls === 1 ? '금화를 잃고 HP가 30 줄었다.' : '금화 1250과 HP 30을 잃었다.'));
        return calls;
    };
    assert.equal(await run('rpg'), 2);
    assert.equal(await run('single'), 1);
});
test('speech levels are read, merged and sent', async () => {
    assert.deepEqual(parseScene('- Mabel -> Theo || 해체 || hides worry\nnothing here'), [{ pair: 'Mabel → Theo', level: '해체', sense: 'hides worry' }]);
    assert.deepEqual(mergeLevels([{ pair: 'A → B', level: '해요체' }], [{ pair: 'a → b', level: '해체' }]), [{ pair: 'a → b', level: '해체' }]);
    const out = await translate(job('"Hey," Mabel said.', { scene: true }), async () => `<scene>Mabel -> Theo || 해체</scene>${full('"야." 메이블이 말했다.')}`);
    assert.equal(out.scene[0].level, '해체');
    const [system, user] = buildTranslation(job('x', { languages: ['en'], scene: true, levels: out.scene, corrections: [['가요', '가']] }));
    assert.match(system.content, /<scene>/);
    assert.match(user.content, /Mabel → Theo: 해체/);
    assert.match(user.content, /before: 가요\nafter: 가/);
    assert.doesNotMatch(buildReview(job('x', { languages: ['en'], scene: true }), 'd')[0].content, /<scene>/);
});
test('the user\'s rewrites become examples', () => {
    assert.deepEqual(rewrittenLines('안녕하세요.\n빵 드세요.', '안녕하세요.\n빵 먹어.'), [['빵 드세요.', '빵 먹어.']]);
    assert.deepEqual(rewrittenLines('하나\n둘', '하나'), []);
    const record = { manual: true, text: '빵 먹어.', past: [{ text: '중간', manual: true }, { text: '빵 드세요.' }] };
    assert.deepEqual(corrections([{ text: 'x' }, record]), [['빵 드세요.', '빵 먹어.']]);
});
test('banned Latin words need borders', () => {
    assert.deepEqual(findBanned('Hello there', ['hell']), []);
    assert.deepEqual(findBanned('What the HELL, darlings', ['hell', 'darling']), ['hell', 'darling']);
    assert.deepEqual(findBanned('당신은', ['당신']), ['당신']);
});
test('Korean hints and refusals in another script', () => {
    assert.deepEqual(matchHints('오늘 진짜 킹받네', ['ko']).map(([term]) => term), ['킹받']);
    assert.equal(looksUntranslated('申し訳ありませんが、お手伝いできません。', 'en'), true);
});

test('every translation carries the voice and humour rules, and the slang behind a joke is explained', () => {
    const [system] = buildTranslation({ target: 'Korean', languages: ['en'], freedom: 1, source: 'Hi.', footnotes: 'off' });
    assert.match(system.content, /Voice and humour/);
    const terms = matchHints('Folded already? That bread is undefeated, shorty.', ['en']).map(([term]) => term);
    assert.deepEqual(terms.sort(), ['folded', 'shorty', 'undefeated']);
});

test('names stand in for macros in the instructions', () => {
    globalThis.SillyTavern = { getContext: () => ({
        name1: 'Mina', groupId: null, characterId: 0, characters: [{ avatar: 'a.png', name: 'Mabel' }], chatMetadata: {},
        extensionSettings: { naratmal: { common: { instruction: '{{user}} is a guest.' }, characters: { 'a.png': { instruction: '{{char}} brags.', outInstruction: 'To {{Char}}.' } } } },
    }) };
    const scopes = resolveScopes({ is_user: false, name: 'Mabel' });
    assert.equal(scopes.instructions.common, 'Mina is a guest.');
    assert.equal(scopes.instructions.character, 'Mabel brags.');
    assert.equal(scopes.outInstructions.character, 'To Mabel.');
});

test('swearing is set per person and reaches the model only when chosen', () => {
    const base = { target: 'Korean', languages: ['en'], freedom: 3, source: 'Hi.' };
    const loud = newCard({ name: 'Mabel', swear: 'max', swearStyle: '짧게 툭툭' });
    const calm = newCard({ name: 'Theo', swear: 'bogus' });
    assert.equal(calm.swear, '');
    const [system, user] = buildTranslation({ ...base, cards: [loud, calm], humor: 'bold' });
    assert.match(user.content, /\[Mabel\]\nSwearing: swears very hard[^\n]*Style: 짧게 툭툭\n\n\[Theo\]\n?<?/);
    assert.match(system.content, /Bold humour/);
    assert.match(system.content, /overrides the rules about equal strength/);
    const [plain] = buildTranslation({ ...base, cards: [calm], humor: 'keep' });
    assert.doesNotMatch(plain.content, /Bold humour|overrides the rules about equal strength/);
    assert.doesNotMatch(describeCard({ name: 'Old card' }), /Swearing/);
});

test('the comedy pass runs after the review and is rolled back when it breaks something', async () => {
    const job = { source: 'She had one job, {{user}}.', target: 'Korean', freedom: 3, review: true, punch: true };
    const run = async last => {
        const steps = [];
        const replies = ['할 일이 있었다, ⟦0⟧.', '할 일은 하나였다, ⟦0⟧.', last];
        const result = await translate(job, async () => `<translation>${replies.shift()}</translation>`, step => steps.push([step.step, step.pass ?? 0, step.passes]));
        return [result.text, steps];
    };
    const [good, steps] = await run('할 일은 딱 하나, ⟦0⟧.');
    assert.equal(good, '할 일은 딱 하나, {{user}}.');
    assert.deepEqual(steps, [['translate', 0, 3], ['review', 1, 3], ['punch', 2, 3]]);
    assert.equal((await run('이름이 사라진 번역문.'))[0], '할 일은 하나였다, {{user}}.');
});

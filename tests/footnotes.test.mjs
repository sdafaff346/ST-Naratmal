import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMarkers, renderFootnotes } from '../src/footnotes.js';
import { translate } from '../src/engine.js';
import { buildTranslation } from '../src/prompt.js';

test('orphan markers and notes disappear, order is renumbered', () => {
    const out = cleanMarkers('빵⟦n3⟧ 과 ⟦n9⟧차⟦n1⟧', [{ number: 1, text: '차 설명' }, { number: 3, text: '빵 설명' }, { number: 5, text: '없는 것' }]);
    assert.equal(out.text, '빵⟦n1⟧ 과차⟦n2⟧');
    assert.deepEqual(out.footnotes, ['빵 설명', '차 설명']);
});
test('display modes', () => {
    const text = '첫 문단⟦n1⟧.\n\n둘째 문단.';
    const notes = ['<b>"설명"</b>'];
    assert.equal(renderFootnotes(text, notes, 'off'), '첫 문단.\n\n둘째 문단.');
    assert.doesNotMatch(renderFootnotes(text, notes, 'tap'), /<b>/);
    assert.ok(renderFootnotes(text, notes, 'below').indexOf('nrt-fn-line') < renderFootnotes(text, notes, 'below').indexOf('둘째'));
    assert.match(renderFootnotes(text, notes, 'end'), /<details/);
    assert.equal(renderFootnotes(text, ['설명'], 'tap', true), '첫 문단¹.\n\n둘째 문단.\n\n¹ 설명');
});
test('engine returns footnotes and keeps markers apart from protected parts', async () => {
    const out = await translate({ source: 'Hi {{user}}, he pled the Fifth.', target: 'Korean', footnotes: 'few' }, async () => '<translation>안녕 ⟦0⟧, 걔 묵비권⟦n1⟧ 썼어.</translation><footnotes>1 || 미국 헌법 수정 제5조의 권리.</footnotes>');
    assert.equal(out.text, '안녕 {{user}}, 걔 묵비권⟦n1⟧ 썼어.');
    assert.deepEqual(out.footnotes, ['미국 헌법 수정 제5조의 권리.']);
});
test('footnotes off removes stray markers', async () => {
    const out = await translate({ source: 'Hello there, baker.', target: 'Korean' }, async () => '<translation>안녕⟦n1⟧, 제빵사.</translation>');
    assert.equal(out.text, '안녕, 제빵사.');
});
test('merged paragraphs are retried', async () => {
    let calls = 0;
    await translate({ source: 'One.\n\nTwo.\n\nThree.\n\nFour.', target: 'Korean' }, async () => `<translation>${++calls === 1 ? '하나 둘 셋 넷.' : '하나.\n\n둘.\n\n셋.\n\n넷.'}</translation>`);
    assert.equal(calls, 2);
});
test('every style keeps the story first and has its own note', () => {
    const prompts = ['close', 'natural', 'vivid'].map(style => buildTranslation({ target: 'Korean', languages: ['en'], source: 'x', style })[0].content);
    assert.equal(new Set(prompts).size, 3);
    for (const prompt of prompts) assert.match(prompt, /1\. Same story[\s\S]*2\. Same effect[\s\S]*Chosen style/);
});

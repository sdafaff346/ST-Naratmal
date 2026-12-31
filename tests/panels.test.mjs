import test from 'node:test';
import assert from 'node:assert/strict';
import { hash } from '../src/hash.js';
import { show } from '../src/messages.js';
import { translate } from '../src/engine.js';
import { keptRanges, panelsFor } from '../src/panels.js';

function drawn(mes, blocks) {
    const sent = [];
    const message = { mes, extra: { naratmal: { direction: 'in', hash: hash(mes), text: '번역', view: 'translated' } } };
    const element = { querySelector: () => null, querySelectorAll: () => blocks.map(textContent => ({ textContent })) };
    globalThis.SillyTavern = { getContext: () => ({ chat: [message], extensionSettings: {}, updateMessageBlock() {}, eventSource: { emit: (...args) => sent.push(args) } }) };
    globalThis.document = { querySelector: () => element };
    globalThis.TavernHelper = { refreshOneMessage() { throw new Error('draws the original'); } };
    show(message);
    return sent;
}

test('a page made by a display regex is drawn again after a translation', () => {
    assert.deepEqual(drawn('<ovenpanel>Bread</ovenpanel>', ['<!DOCTYPE html>\n<html><body>Bread</body></html>']), [['TH_REQUEST_RENDER_MESSAGE', 0]]);
    assert.deepEqual(drawn('Some code.', ['const bread = 3;']), []);
    assert.deepEqual(drawn('No code.', []), []);
});

test('a panel tag that stood alone does not end up inside a sentence', async () => {
    const run = (source, answer) => translate({ source, target: 'Korean' }, async () => `<translation>${answer}</translation>`).then(result => result.text);
    assert.equal(await run('She smiled.\n\n<OvenUI/>\n\nBread.', '그녀가 웃었다. ⟦0⟧ 빵이다.'), '그녀가 웃었다.\n<OvenUI/>\n빵이다.');
    assert.equal(await run('She <b>smiled</b> now.', '그녀가 지금 ⟦0⟧웃었다⟦1⟧.'), '그녀가 지금 <b>웃었다</b>.');
});

const kept = (text, find, put, target = 'ko', skip = []) => {
    const [, body, flags] = find.match(/^\/([\s\S]+)\/([a-z]*)$/);
    return keptRanges(text, [{ find: new RegExp(body, `${flags.replace('g', '')}dy`), put }], target, skip).map(([from, to]) => text.slice(from, to));
};
const PANEL = '```html\n<html><body>$1 $2</body></html>\n```';

test('only the words a regex looks for are kept', () => {
    const find = '/<oven>\\s*Location: (.*)\\s*Baked Loaves: (.*)\\s*<\\/oven>/g';
    assert.deepEqual(kept('She smiled.\n<oven>\nLocation: the old bakery\nBaked Loaves: nine warm ones\n</oven>', find, PANEL), ['Location: ', 'Baked Loaves: ']);
    assert.deepEqual(kept('Location: here', find, PANEL), []);
    assert.deepEqual(kept('<oven>any warm words</oven>', '/<oven>([\\s\\S]*?)<\\/oven>/g', PANEL), []);
    assert.deepEqual(kept('[Oven|warm bread|three]', '/\\[Oven\\|(.*?)\\|(.*?)\\]/g', PANEL), ['Oven|']);
    assert.deepEqual(kept('[Oven] warm bread [End]', '/\\[Oven\\][\\s\\S]*?\\[End\\]/g', '<div>{{match}}</div>'), ['Oven]', 'End]']);
});

test('short values that need certain letters are kept, prose is not', () => {
    assert.deepEqual(kept('Mood{happy}', '/Mood\\{([a-z]+)\\}/g', PANEL), ['Mood', 'happy']);
    const prose = '*She carried the warm bread over to the long wooden table by the window*';
    assert.deepEqual(kept(prose, '/\\*([a-zA-Z ]+)\\*/g', '<div>$1</div>'), []);
});

test('a regex that only colours or swaps words leaves the translation alone', () => {
    assert.deepEqual(kept('"Hello there," said Mabel.', '/"([^"]*)"/g', '<span>"$1"</span>'), []);
    assert.deepEqual(kept('Mabel came.', '/(Mabel)/g', '<span>$1</span>'), []);
    assert.deepEqual(kept('Mabel came.', '/Mabel/g', '<font>{{match}}</font>'), []);
    assert.deepEqual(kept('She came.', '/^([A-Z])/g', '<div class="big">$1</div>'), []);
});

test('names that the script of a panel looks for are kept', () => {
    const put = '```html\n<html><script>const place = read("Location");</script>$1</html>\n```';
    assert.deepEqual(kept('<oven>\nLocation: bakery\nSmell: bread\n</oven>', '/<oven>([\\s\\S]*?)<\\/oven>/g', put), ['Location']);
});

test('a slow regex does not hold up the translation', () => {
    const start = Date.now();
    kept(`<oven>${'warm bread '.repeat(20000)}</oven>`, '/<oven>([\\s\\S]*?)<\\/oven>/g', PANEL);
    assert.ok(Date.now() - start < 1500, `${Date.now() - start} ms`);
});

test('the kept words come back and the regex still matches', async () => {
    const source = 'She smiled.\n\n<oven>\nLocation: the bakery\n</oven>';
    const find = /<oven>\s*Location: (.*)\s*<\/oven>/;
    const keep = keptRanges(source, [{ find: new RegExp(find.source, 'dy'), put: PANEL }], 'ko');
    let sent = '';
    const { text } = await translate({ source, target: 'Korean', keep }, async messages => {
        sent = messages.at(-1).content.match(/<source>\n([\s\S]*)\n<\/source>/)[1];
        return `<translation>${sent.replace('She smiled.', '그녀가 웃었다.').replace('the bakery', '빵집')}</translation>`;
    });
    assert.doesNotMatch(sent, /Location/);
    assert.equal(text.match(find)?.[1], '빵집');
});

test('the regexes in use are read from the settings', () => {
    const item = { findRegex: '/Oven: (.*)/g', replaceString: '<div>$1</div>', markdownOnly: true, placement: [2] };
    const read = (regex, more = {}) => {
        globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { regex, ...more } }) };
        return panelsFor({ is_user: false }).length;
    };
    assert.equal(read([item]), 1);
    assert.equal(read([item], { disabledExtensions: ['regex'] }), 0);
    assert.equal(read([{ ...item, disabled: true }, { ...item, markdownOnly: false }, { ...item, placement: [1] }, { ...item, replaceString: '' }, { ...item, findRegex: '/(/' }, null]), 0);
    assert.equal(read(undefined), 0);
});

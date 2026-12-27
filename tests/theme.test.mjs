import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, palette } from '../src/theme.js';

test('text stays readable on every background, even with a wrong theme colour', () => {
    for (const back of [[255, 255, 255], [253, 249, 252], [35, 35, 35], [0, 0, 0], [128, 128, 128], [240, 200, 210], [30, 50, 90]]) {
        for (const text of [[244, 242, 240], [30, 40, 60], [128, 128, 128]]) {
            const colors = palette(back, [text], [90, 110, 200]);
            assert.ok(contrast(colors.text, back) >= 4.5, `text on ${back}`);
            assert.ok(contrast(colors.accent, colors.card) >= 4.5, `accent on ${back}`);
            assert.ok(contrast(colors.text, colors.card) >= 4.5, `text on the card on ${back}`);
            assert.ok(contrast(colors.hint, back) >= 4.4, `hint on ${back}`);
            assert.ok(contrast(colors.on, colors.accent) >= 4.2, `button on ${back}`);
        }
    }
});

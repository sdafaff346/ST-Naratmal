// Colours of the panel and its windows. SillyTavern themes often repaint only the background with custom CSS,
// so the text colour is chosen from what is really painted behind it, not from the theme's variables.

import { settings } from './store.js';

const FIXED = {
    dark: { back: [21, 23, 28], card: [31, 34, 41], text: [236, 238, 242], accent: [158, 182, 255] },
    light: { back: [243, 244, 246], card: [255, 255, 255], text: [27, 30, 37], accent: [45, 79, 156] },
};
const ACCENT = [242, 162, 92];
const BLACK = [24, 22, 21];
const WHITE = [250, 249, 247];

let pixel = null;
/** Any CSS colour -> [r, g, b, alpha 0..1]. */
function parse(color) {
    pixel ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = 'rgba(0,0,0,0)';
    pixel.fillStyle = color;
    pixel.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
}

export function contrast(one, two) {
    const light = color => {
        const [r, g, b] = color.map(part => part / 255).map(part => part <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * b;
    };
    const [high, low] = [light(one), light(two)].sort((a, b) => b - a);
    return (high + .05) / (low + .05);
}

/** @param {number} share how much of the first colour */
export const blend = (one, two, share) => one.slice(0, 3).map((part, index) => Math.round(part * share + two[index] * (1 - share)));

/** The first colour that reads well on the background, else black or white. */
export function readable(candidates, back, needed = 4.5) {
    return candidates.find(color => contrast(color, back) >= needed) ?? (contrast(BLACK, back) > contrast(WHITE, back) ? BLACK : WHITE);
}

/** The theme's own colour, moved towards black or white only as far as reading needs. */
function near(color, back) {
    const end = contrast(BLACK, back) > contrast(WHITE, back) ? BLACK : WHITE;
    for (let share = 1; share > 0; share -= .1) if (contrast(blend(color, end, share), back) >= 4.6) return blend(color, end, share);
    return end;
}

export function palette(back, texts, wanted, own) {
    const text = readable(texts, back);
    // A card is a little closer to the text; on middling greys that would cost legibility, so it steps away instead.
    const step = blend(text, back, .05);
    const away = contrast(BLACK, text) > contrast(WHITE, text) ? BLACK : WHITE;
    const card = own ?? (contrast(text, step) >= 6 ? step : blend(away, back, .1));
    const accent = near(wanted, card);
    const soft = blend(text, card, .07);
    const quiet = blend(text, card, .7);
    return {
        back, card, text, accent, soft,
        on: readable([WHITE], accent),
        hint: contrast(quiet, soft) >= 4.5 ? quiet : text,
        line: blend(text, card, .12),
        off: blend(text, card, .42),
        dark: contrast(WHITE, back) > contrast(BLACK, back),
    };
}

/** What is painted behind an element, or null when a picture or nothing solid is there. */
function painted(element) {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.backgroundImage.includes('url(')) return null;
        const stops = style.backgroundImage === 'none' ? [] : (style.backgroundImage.match(/(?:rgba?|color|oklch|oklab|hsla?|lab|lch)\([^()]*\)/g) ?? []).map(parse);
        if (stops.length) layers.push([0, 1, 2, 3].map(index => stops.reduce((sum, stop) => sum + stop[index], 0) / stops.length));
        const color = parse(style.backgroundColor);
        if (color[3]) layers.push(color);
        if (layers.at(-1)?.[3] > .97) break;
    }
    if (!layers.length) return null;
    const cover = 1 - layers.reduce((rest, layer) => rest * (1 - layer[3]), 1);
    if (cover < .75) return null;
    return layers.reverse().reduce((under, layer) => under ? blend(layer, under, layer[3]) : layer.slice(0, 3), null);
}

const known = new Set();

export function paint(element) {
    known.add(element);
    const mode = settings().theme;
    element.classList.remove('nrt-solid');
    const theme = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    let colors;
    if (FIXED[mode]) {
        const { back, card, text, accent } = FIXED[mode];
        colors = palette(back, [text], accent, card);
        element.classList.add('nrt-solid');
    } else {
        const texts = [parse(getComputedStyle(element.parentElement ?? element).color)];
        if (theme('--SmartThemeBodyColor')) texts.push(parse(theme('--SmartThemeBodyColor')));
        const accent = theme('--SmartThemeQuoteColor') ? parse(theme('--SmartThemeQuoteColor')).slice(0, 3) : ACCENT;
        let back = painted(element);
        if (!back) {
            // A wallpaper shows through: lay our own sheet under the text.
            back = contrast(texts[0], BLACK) > contrast(texts[0], WHITE) ? [35, 35, 35] : [252, 251, 250];
            element.classList.add('nrt-solid');
        }
        colors = palette(back, texts.map(color => color.slice(0, 3)), accent);
    }
    for (const name of ['back', 'text', 'accent', 'soft', 'on', 'hint', 'line', 'off', 'card']) element.style.setProperty(`--nrt-${name}`, `rgb(${colors[name].join(' ')})`);
    element.dataset.nrtShade = colors.dark ? 'dark' : 'light';
    // The window around our sheet takes the same colours, buttons included.
    const frame = element.classList.contains('nrt-dialog') && element.closest('dialog.popup');
    if (frame) {
        frame.classList.toggle('nrt-frame', element.classList.contains('nrt-solid'));
        for (const name of ['card', 'text', 'soft', 'accent', 'on']) frame.style.setProperty(`--nrt-${name}`, `rgb(${colors[name].join(' ')})`);
    }
}

let waiting = 0;
function repaint() {
    clearTimeout(waiting);
    // Theme changes fade in, so the final colour is measured a moment later.
    waiting = setTimeout(() => {
        for (const element of known) element.isConnected ? paint(element) : known.delete(element);
    }, 350);
}

export function watchTheme() {
    new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
    new MutationObserver(repaint).observe(document.body, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
    new MutationObserver(repaint).observe(document.head, { childList: true, subtree: true, characterData: true });
}

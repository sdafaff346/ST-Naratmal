// Colours of the panel and its windows. SillyTavern themes often repaint only the background with custom CSS,
// so the text colour is chosen from what is really painted behind it, not from the theme's variables.

import { settings } from './store.js';

const FIXED = {
    dark: { back: [35, 35, 35], text: [244, 242, 240] },
    light: { back: [255, 255, 255], text: [42, 38, 36] },
};
const ACCENTS = [[242, 162, 92], [168, 82, 14]];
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

export function palette(back, texts, accents) {
    const text = readable(texts, back);
    const accent = readable(accents, back);
    const soft = blend(text, back, .07);
    const quiet = blend(text, back, .74);
    return {
        back, text, accent, soft,
        on: readable([[42, 21, 0]], accent),
        hint: contrast(quiet, soft) >= 4.5 ? quiet : text,
        line: blend(text, back, .24),
        off: blend(text, back, .5),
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
        colors = palette(FIXED[mode].back, [FIXED[mode].text], ACCENTS);
        element.classList.add('nrt-solid');
    } else {
        const texts = [parse(getComputedStyle(element.parentElement ?? element).color)];
        if (theme('--SmartThemeBodyColor')) texts.push(parse(theme('--SmartThemeBodyColor')));
        const accents = theme('--SmartThemeQuoteColor') ? [parse(theme('--SmartThemeQuoteColor')), ...ACCENTS] : ACCENTS;
        let back = painted(element);
        if (!back) {
            // A wallpaper shows through: lay our own sheet under the text.
            back = contrast(texts[0], BLACK) > contrast(texts[0], WHITE) ? [35, 35, 35] : [252, 251, 250];
            element.classList.add('nrt-solid');
        }
        colors = palette(back, texts.map(color => color.slice(0, 3)), accents.map(color => color.slice(0, 3)));
    }
    for (const name of ['back', 'text', 'accent', 'soft', 'on', 'hint', 'line', 'off']) element.style.setProperty(`--nrt-${name}`, `rgb(${colors[name].join(' ')})`);
    element.dataset.nrtShade = colors.dark ? 'dark' : 'light';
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

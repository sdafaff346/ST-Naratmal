// The icons of a message. They wait behind the three dots; the settings can bring any of them out.

import { saveSettings, settings } from './store.js';
import { HAT } from './mascot.js';

/** In the order they stand: shape, title, and the name used in the settings. SillyTavern keeps an eye and a copy icon behind the dots for other things. */
export const ICONS = {
    hat: ['', '나랏말로 번역', '번역하고 펼치기'],
    view: ['fa-right-left', '원문 보기', '원문 보기'],
    again: ['fa-rotate-right', '다시 번역', '다시 번역'],
    another: ['fa-table-columns', '하나 더 받아 고르기', '하나 더 받아 고르기'],
    copy: ['fa-clipboard', '보이는 글 복사', '보이는 글 복사'],
    remove: ['fa-eraser', '번역 지우기', '번역 지우기'],
};

export const outside = () => settings().outside.split(',').filter(key => Object.hasOwn(ICONS, key));

const markup = ([key, [shape, title]]) => `<div class="mes_button nrt-${key}${shape ? ` nrt-extra fa-solid ${shape}` : ''}" role="button" tabindex="0" title="${title}" aria-label="${title}"${shape ? ' hidden' : ''}>${shape ? '' : HAT}</div>`;

/** Adds missing icons and puts each one where the settings want it. */
export function placeIcons(root) {
    const out = outside();
    const order = Object.keys(ICONS).reverse();
    const wanted = Object.keys(ICONS).filter(key => out.includes(key)).join();
    for (const holder of root.querySelectorAll('.mes_buttons')) {
        const fresh = !holder.querySelector('.nrt-hat');
        if (!fresh && holder.dataset.nrtOut === wanted) continue;
        if (fresh) holder.insertAdjacentHTML('afterbegin', Object.entries(ICONS).map(markup).join(''));
        const dots = holder.querySelector('.extraMesButtons') ?? holder;
        for (const key of order) (out.includes(key) ? holder : dots).prepend(holder.querySelector(`.nrt-${key}`));
        holder.dataset.nrtOut = wanted;
    }
}

export function bringOut(key, on) {
    const chosen = new Set(outside());
    if (on) chosen.add(key);
    else chosen.delete(key);
    settings().outside = Object.keys(ICONS).filter(name => chosen.has(name)).join();
    saveSettings();
    for (const id of ['message_template', 'chat']) {
        const root = document.getElementById(id);
        if (root) placeIcons(root);
    }
}

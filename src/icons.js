// The icons of a message. They wait behind the three dots; the settings can bring any of them out.

import { saveSettings, settings } from './store.js';
import { HAT } from './mascot.js';

/** In the order they stand: shape, title, and the name and explanation used in the settings. SillyTavern keeps an eye and a copy icon behind the dots for other things. */
export const ICONS = {
    hat: ['', '나랏말로 번역', '번역하기', '누르면 번역해요. 번역한 뒤에는 원문과 번역을 문단마다 펼쳐 보고 고쳐요.'],
    view: ['fa-right-left', '원문 보기', '원문 보기', '원문과 번역을 바꿔 봐요.'],
    again: ['fa-rotate-right', '다시 번역', '다시 번역', '번역이 마음에 안 들 때 새로 옮겨요.'],
    another: ['fa-table-columns', '하나 더 받아 고르기', '하나 더 받아 고르기', '번역을 하나 더 받아 나란히 놓고 골라요.'],
    word: ['fa-book', '사전에 넣기', '사전에 넣기', '원문과 번역에서 낱말을 하나씩 눌러 서책에 적어요.'],
    copy: ['fa-clipboard', '보이는 글 복사', '보이는 글 복사', '지금 보이는 글을 복사해요.'],
    remove: ['fa-eraser', '번역 지우기', '번역 지우기', '번역만 지우고 원문은 남겨요.'],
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

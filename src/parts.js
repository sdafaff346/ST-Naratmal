// Small pieces every screen is built from.

import { ctx, settings } from './store.js';
import { paint } from './theme.js';
import { mascot } from './mascot.js';
import { profiles } from './request.js';

export const STYLE = {
    close: ['원문 가깝게', '비유와 문장 모양을 되도록 살려요. 농담은 그래도 웃겨야 해요.'],
    natural: ['자연스럽게', '매끄러운 한국어로 옮기되 인물의 배경은 지켜요. 웃음과 감정의 세기는 원문만큼이에요.'],
    vivid: ['생생하게', '웃기거나 으스대거나 화내는 대목을 더 과감하게 옮겨요. 조용한 장면은 그대로 둬요.'],
};
export const styleNames = Object.fromEntries(Object.entries(STYLE).map(([key, [label]]) => [key, label]));
export const ERASE = { okButton: '지우기', cancelButton: '취소' };

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
export const options = (map, value) => Object.entries(map).map(([key, label]) => `<option value="${escape(key)}"${key === value ? ' selected' : ''}>${escape(label)}</option>`).join('');
export const field = (label, control, hint = '') => `<label class="nrt-field"><span>${label}</span>${control}${hint ? `<small>${hint}</small>` : ''}</label>`;
export const button = (action, label, extra = '') => `<button type="button" class="nrt-button" data-act="${action}" ${extra}>${label}</button>`;
export const mainButton = (...args) => button(...args).replace('nrt-button', 'nrt-button nrt-main');
export const pony = state => settings().pony === 'off' ? '' : mascot(state, settings().pony === 'move');
export const oneLine = (text, most = 80) => {
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > most ? `${flat.slice(0, most)}…` : flat;
};

/** Connection profiles as choices; one that was deleted stays visible until another is picked. */
export function modelChoices(first, value) {
    const known = { ...first, ...Object.fromEntries(profiles().map(item => [item.id, item.name])) };
    return known[value] ? known : { ...known, [value]: '없어진 프로필 (다시 골라 주세요)' };
}

export function dialog(html) {
    const element = document.createElement('div');
    element.className = 'nrt nrt-dialog';
    element.innerHTML = html;
    return element;
}

export function popup(content, ok, more = {}) {
    const { Popup, POPUP_TYPE } = ctx();
    // The window is put on the page by show(), right after this.
    queueMicrotask(() => content.isConnected && paint(content));
    return new Popup(content, POPUP_TYPE.CONFIRM, '', { okButton: ok, cancelButton: '취소', wide: true, allowVerticalScrolling: true, ...more });
}

/** Keeps the window open, with everything typed, until the needed boxes are filled. */
export const checked = find => ({ onClosing: box => {
    const problem = box.result ? find() : '';
    if (problem) toastr.warning(problem, '나랏말');
    return !problem;
} });

export function readForm(element) {
    const values = {};
    for (const input of element.querySelectorAll('[data-field]')) values[input.dataset.field] = input.type === 'checkbox' ? input.checked : input.value.trim();
    return values;
}

/** Phones that open SillyTavern over plain http have no clipboard API, so an invisible box does it there. */
export async function copy(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch { /* The old way below. */ }
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(box);
    box.select();
    const done = document.execCommand('copy');
    box.remove();
    return done;
}

export function saveFile(name, content) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const now = new Date();
    link.download = `${name}-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

/**
 * A window to tick messages in. Returns the ticked ones, or null.
 * @param {{message: object, text: string, group: string, on?: boolean, note?: string}[]} rows
 */
export async function pickMessages({ title, hint, ok, noun, rows, groups }) {
    const chat = ctx().getCurrentChatId();
    const many = Object.entries(groups).filter(([key]) => rows.some(row => row.group === key));
    const element = dialog(`<h3>${title}</h3><p class="nrt-hint">${hint}</p>
<div class="nrt-row nrt-groups">${many.map(([key, label]) => `<label class="nrt-tick"><input type="checkbox" data-way="${key}"><span>${label} ${rows.filter(row => row.group === key).length}개 모두</span></label>`).join('')}</div>
<div class="nrt-choose">${rows.map(({ message, text, group, on, note }, index) => `<label class="nrt-tick"><input type="checkbox" data-at="${index}" data-of="${group}"${on ? ' checked' : ''}><span>${escape(oneLine(text))}<small>${ctx().chat.indexOf(message)}번 ${escape(message.name)}${note ? `. ${escape(note)}` : ''}</small></span></label>`).join('')}</div><p class="nrt-hint" aria-live="polite" data-count></p>`);
    const boxes = [...element.querySelectorAll('[data-at]')];
    const count = () => {
        for (const all of element.querySelectorAll('[data-way]')) all.checked = boxes.every(box => box.dataset.of !== all.dataset.way || box.checked);
        element.querySelector('[data-count]').textContent = `고른 ${noun} ${boxes.filter(box => box.checked).length}개`;
    };
    element.addEventListener('change', ({ target }) => {
        if (target.dataset.way) for (const box of boxes) if (box.dataset.of === target.dataset.way) box.checked = target.checked;
        count();
    });
    count();
    if (!await popup(element, ok, { wide: false }).show() || ctx().getCurrentChatId() !== chat) return null;
    const chosen = boxes.filter(box => box.checked).map(box => rows[box.dataset.at].message);
    if (!chosen.length) toastr.info(`고른 ${noun}이 없어요.`, '나랏말');
    return chosen.length ? chosen : null;
}

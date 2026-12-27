// What unfolds under a message when its hat is pressed: the reply and its translation paired paragraph by paragraph.

import { ctx, settings, speakersOf } from './store.js';
import { another, combine, forgetLevels, isBusy, outdated, recordOf, saveEdit, translateMessage } from './messages.js';
import { align, join } from './pairs.js';
import { newWord } from './words.js';
import { stripMarkers } from './footnotes.js';
import { paint } from './theme.js';
import { addWord, bookField, desk, wordForm } from './notebook.js';
import { button, dialog, escape, field, mainButton, modelChoices, oneLine, options, pony, styleNames } from './parts.js';

/** message object -> { element, record, view, ... } for the sheets that are open */
const open = new Map();

const marks = text => escape(text).replace(/⟦n(\d+)⟧/g, '<sup>$1</sup>');
const list = (title, items) => items?.length ? `<section><h4>${title}</h4><ul>${items.map(item => `<li>${item}</li>`).join('')}</ul></section>` : '';

function notes(record) {
    const inside = `${list('속뜻 풀이', record.notes?.map(note => `<b>${escape(note.source)}</b>: ${escape(note.meaning)}${note.used ? ` → ${escape(note.used)}` : ''}`))}
${list('말높이', record.scene?.map(item => `<b>${escape(item.pair)}</b>: ${escape(item.level)}${item.sense ? ` (${escape(item.sense)})` : ''}`))}
${record.scene?.length ? `<div class="nrt-row">${button('levels', '이 채팅의 말높이 기억 지우기')}</div>` : ''}
${list('역주', record.footnotes?.map((note, index) => `${index + 1}. ${escape(note)}`))}
${record.past?.length ? `<section><h4>이전 번역</h4><ul class="nrt-past">${record.past.map((item, index) => `<li><span>${escape(oneLine(stripMarkers(item.text), 60))}${item.manual ? '<i>직접 고침</i>' : ''}</span>${button('past', '나란히 놓기', `data-index="${index}"`)}</li>`).join('')}</ul></section>` : ''}`;
    return inside.trim() ? `<details class="nrt-more"><summary>풀이와 이전 번역</summary>${inside}</details>` : '';
}

function pairsView({ record, source, now }) {
    const own = record.direction === 'out';
    return `<p class="nrt-hint">${own ? '위는 AI가 읽는 글, 아래는 내가 쓴 글이에요. 내가 쓴 글을 고치면 AI가 읽을 글도 다시 옮겨요.' : `문단마다 원문과 번역이 짝지어 있어요. 번역을 누르면 바로 고칠 수 있어요.${record.footnotes?.length ? ' ⟦n1⟧은 역주 자리예요.' : ''}`}</p>
<ol class="nrt-pairs">${source.parts.map((part, index) => `<li><p class="nrt-from">${escape(part)}</p><textarea class="nrt-to" rows="1" data-part="${index}" data-swipe-ignore="true" aria-label="${index + 1}번째 문단 ${own ? '내가 쓴 글' : '번역'}">${escape(now.parts[index])}</textarea></li>`).join('')}</ol>
<div class="nrt-row nrt-keep" hidden>${own ? mainButton('revise', '고친 글 다시 옮기기') : mainButton('save', '고친 번역 저장')}</div>
${notes(record)}`;
}

function askView({ record }) {
    const now = record.style ?? settings().style;
    return `<p>지금 번역 옆에 놓을 번역을 하나 더 받아요. 마음에 드는 문단만 골라 쓸 수 있어요.</p>
<div class="nrt-pair">${field('번역 방식', `<select class="text_pole" data-ask="style">${options(styleNames, now === 'vivid' ? 'natural' : 'vivid')}</select>`)}${field('모델', `<select class="text_pole" data-ask="profile">${options(modelChoices({ '': '지금 연결된 모델' }, settings().profile), settings().profile)}</select>`)}</div>
<div class="nrt-row">${mainButton('get', '받기')}${button('back', '그만두기')}</div>`;
}

const waitView = () => `<div class="nrt-job" role="status">${pony('run')}<span>번역을 하나 더 받는 중이에요</span>${button('back', '취소')}</div>`;

function chooseView({ record, other, picks, source }) {
    const [left, right] = align(record.text, other.text);
    // The original is shown only when it falls into the same pieces.
    const three = align(source.text, record.text, other.text)[0].parts;
    const from = three.length === left.parts.length ? three : [];
    const cell = (text, index, side) => `<button type="button" class="nrt-cell" data-pick="${index}" data-side="${side}" aria-pressed="${picks[index] === Boolean(side)}">${marks(text)}</button>`;
    return `<p class="nrt-hint">마음에 드는 쪽을 문단마다 눌러 주세요. 지금 번역은 이전 번역에 남아요.</p>
<div class="nrt-sides">${button('all', '지금 번역 모두', 'data-side="0"')}${button('all', `${other.title} 모두`, 'data-side="1"')}</div>
<ol class="nrt-pairs nrt-two">${left.parts.map((part, index) => `<li>${from[index] ? `<p class="nrt-from">${escape(from[index])}</p>` : ''}<div class="nrt-cells">${cell(part, index, 0)}${cell(right.parts[index], index, 1)}</div></li>`).join('')}</ol>
<div class="nrt-row">${mainButton('use', '고른 대로 쓰기')}${button('back', '그만두기')}</div>`;
}

const VIEWS = { pairs: pairsView, ask: askView, wait: waitView, choose: chooseView };

const grow = area => {
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight + 2}px`;
};

function draw(state) {
    const { element, message } = state;
    state.record = recordOf(message);
    const [source, now] = align(message.mes, state.record.text);
    Object.assign(state, { source: { ...source, text: message.mes }, now });
    element.innerHTML = `<div class="nrt-sheet-top"><b>${state.view === 'pairs' ? '문단 짝' : '나란히 고르기'}</b>${button('close', '접기')}</div>${VIEWS[state.view](state)}`;
    paint(element);
    for (const area of element.querySelectorAll('textarea')) grow(area);
}

const edited = ({ element, now }) => join({ parts: [...element.querySelectorAll('[data-part]')].map(area => area.value.replace(/\r\n?/g, '\n')), gaps: now.gaps }).replace(/\n{3,}/g, '\n\n').trim();
const isDirty = state => state.view === 'pairs' && state.element.isConnected && edited(state) !== join(state.now).replace(/\n{3,}/g, '\n\n').trim();

function shut(message) {
    const state = open.get(message);
    state?.waiting?.abort();
    state?.element.remove();
    open.delete(message);
}

function show(state, view) {
    state.view = view;
    draw(state);
}

const compare = (state, other, picks) => {
    state.other = other;
    const count = align(state.record.text, other.text)[0].parts.length;
    state.picks = Array(count).fill(picks);
    show(state, 'choose');
};

const ACTIONS = {
    close: async state => {
        if (isDirty(state) && !await ctx().Popup.show.confirm('고치던 것을 버릴까요?', '아직 저장하지 않은 문단이 있어요.', { okButton: '버리기', cancelButton: '계속 고치기' })) return;
        shut(state.message);
    },
    save: async state => {
        const text = edited(state);
        if (!text) return void toastr.warning('빈 번역은 저장하지 않았어요.', '나랏말');
        await saveEdit(state.message, text);
        toastr.success(settings().learn ? '저장했어요. 다음 번역부터 이 말맛을 참고해요.' : '저장했어요.', '나랏말');
    },
    revise: async state => {
        const typed = edited(state);
        if (!typed) return void toastr.warning('빈 글로는 바꾸지 않았어요.', '나랏말');
        if (!isBusy(state.message)) await translateMessage(state.message, { force: true, typed });
    },
    levels: async (_, target) => {
        target.disabled = true;
        await forgetLevels();
        target.textContent = '지웠어요. 다음 번역부터 새로 정해요';
    },
    get: async state => {
        const value = name => state.element.querySelector(`[data-ask="${name}"]`).value;
        const choice = { style: value('style'), profile: value('profile') };
        const mine = state.waiting = new AbortController();
        const { record, message } = state;
        show(state, 'wait');
        try {
            const other = await another(message, choice, mine.signal);
            if (state.waiting !== mine || recordOf(message) !== record) return;
            compare(state, { ...other, title: '새 번역' }, false);
        } catch (error) {
            if (error.name === 'AbortError') return;
            toastr.error(error.message, '하나 더 받지 못했어요', { escapeHtml: true });
            if (state.waiting === mine && open.get(message) === state && recordOf(message)) show(state, 'ask');
        } finally {
            if (state.waiting === mine) state.waiting = null;
        }
    },
    past: (state, target) => isDirty(state)
        ? void toastr.info('고치던 번역을 먼저 저장하거나 접어 주세요.', '나랏말')
        : compare(state, { ...state.record.past[Number(target.dataset.index)], title: '이전 번역' }, true),
    all: (state, target) => {
        state.picks.fill(target.dataset.side === '1');
        pressed(state);
    },
    use: async state => {
        await combine(state.message, state.other, state.picks);
        if (recordOf(state.message)) show(state, 'pairs');
    },
    back: state => {
        state.waiting?.abort();
        state.waiting = null;
        show(state, 'pairs');
    },
};

function pressed({ element, picks }) {
    for (const cell of element.querySelectorAll('[data-pick]')) cell.setAttribute('aria-pressed', String(picks[cell.dataset.pick] === (cell.dataset.side === '1')));
}

/** Translates a message anew, asking first when something written by hand is at stake. */
export async function again(message) {
    const state = open.get(message);
    const unsaved = Boolean(state) && isDirty(state);
    if ((unsaved || recordOf(message)?.manual) && !await ctx().Popup.show.confirm('다시 번역할까요?', unsaved ? '고치던 문단이 아직 저장되지 않았어요. 다시 번역하면 사라져요.' : '직접 고친 번역은 이전 번역에 남아요.', { okButton: '다시 번역', cancelButton: '취소' })) return;
    if (!isBusy(message)) await translateMessage(message, { force: true });
}

/** Opens or folds the sheet of a translated message. */
export function pressHat(message, holder) {
    const state = open.get(message);
    if (state?.element.isConnected) return ACTIONS.close(state);
    const element = document.createElement('div');
    element.className = 'nrt nrt-sheet';
    const fresh = { element, message, view: 'pairs' };
    holder.querySelector('.mes_text').after(element);
    open.set(message, fresh);
    element.addEventListener('click', ({ target }) => {
        const pressedButton = target.closest('button');
        if (pressedButton?.dataset.act) ACTIONS[pressedButton.dataset.act](fresh, pressedButton);
        else if (pressedButton?.dataset.pick) {
            fresh.picks[pressedButton.dataset.pick] = pressedButton.dataset.side === '1';
            pressed(fresh);
        }
    });
    element.addEventListener('input', ({ target }) => {
        if (!target.matches('textarea')) return;
        grow(target);
        element.querySelector('.nrt-keep').hidden = !isDirty(fresh);
    });
    draw(fresh);
}

/** Opens the sheet where one more translation is asked for; pressed again, it folds. */
export function pressMore(message, holder) {
    if (!open.get(message)?.element.isConnected) pressHat(message, holder);
    else if (open.get(message).view !== 'pairs') return shut(message);
    const state = open.get(message);
    if (isDirty(state)) return void toastr.info('고치던 번역을 먼저 저장하거나 접어 주세요.', '나랏말');
    show(state, 'ask');
}

/** After a translation changed by any road: its open sheet follows. */
export function followSheet(message) {
    const state = open.get(message);
    if (!state) return;
    if (!state.element.isConnected || !recordOf(message)) return shut(message);
    if (state.view === 'pairs' && state.record === recordOf(message) && isDirty(state)) {
        // Only the shown side was switched; what is being typed stays.
        if (join(state.now) === join(align(message.mes, state.record.text)[1])) return;
    }
    state.waiting?.abort();
    state.waiting = null;
    show(state, 'pairs');
}

export function foldAll() {
    for (const message of [...open.keys()]) shut(message);
}

// ---- picking a word out of the text

const flat = text => stripMarkers(text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Pieces of a text that can be tapped, with what lies between them. */
function tokens(text, language) {
    if (typeof Intl.Segmenter !== 'function') return text.split(/([\s"“”.,!?…*]+)/).filter(Boolean).map(piece => ({ piece, word: /[\p{L}\p{N}]/u.test(piece) }));
    return [...new Intl.Segmenter(language, { granularity: 'word' }).segment(text)].map(({ segment, isWordLike }) => ({ piece: segment, word: isWordLike }));
}

/** Words in a row; tapping one and then another takes everything between them. */
function tappable(holder, text, onPick) {
    const pieces = tokens(text);
    holder.innerHTML = pieces.map(({ piece, word }, index) => word ? `<button type="button" data-token="${index}" aria-pressed="false">${escape(piece)}</button>` : escape(piece)).join('');
    let from = -1;
    let to = -1;
    holder.addEventListener('click', ({ target }) => {
        const at = Number(target.dataset?.token ?? -1);
        if (at < 0) return;
        if (from < 0 || (at >= from && at <= to)) from = to = at;
        else [from, to] = [Math.min(from, at), Math.max(to, at)];
        for (const item of holder.querySelectorAll('[data-token]')) item.setAttribute('aria-pressed', String(item.dataset.token >= from && Number(item.dataset.token) <= to));
        onPick(pieces.slice(from, to + 1).map(item => item.piece).join('').trim());
    });
}

/** Offers the paragraph on the other side, so the matching words can be tapped instead of typed. */
async function catchWord(message, text, side) {
    const record = recordOf(message);
    if (!record) return;
    const [source, now] = align(message.mes, record.text);
    const [here, there] = side === 'target' ? [now, source] : [source, now];
    const at = here.parts.findIndex(part => flat(part).includes(flat(text)));
    const other = stripMarkers(at >= 0 ? there.parts[at] : there.parts.join('\n\n')).slice(0, 3000);
    const missing = side === 'target' ? 'source' : 'target';
    // In a group the word goes to whoever is speaking here.
    const speakers = speakersOf(message);
    if (speakers.length === 1) desk.member = speakers[0].avatar;
    const start = newWord({ [side]: text });
    const element = dialog(`<h3>사전에 넣기</h3><p class="nrt-hint">${side === 'target' ? '원문' : '번역'}에서 짝이 되는 말을 눌러 주세요. 여러 낱말이면 처음과 끝을 눌러요.</p><div class="nrt-tokens"></div>${wordForm(start)}${bookField(ctx().getCurrentChatId() ? 'character' : 'common')}`);
    tappable(element.querySelector('.nrt-tokens'), other, picked => { element.querySelector(`[data-field="${missing}"]`).value = picked; });
    const entry = await addWord(element, start);
    if (!entry) return;
    const wrong = [...outdated().entries()].filter(([, reasons]) => reasons.some(reason => reason.endsWith(` → ${entry.target.split(',')[0].trim()}`))).map(([item]) => item);
    toastr.success('사전에 넣었어요.', '나랏말');
    if (wrong.length) await askAgain(wrong, `‘${entry.target}’로 옮기지 않은 번역이 ${wrong.length}개 있어요.`);
}

/** Set by the panel: asks which of these to translate again. */
let askAgain = async () => {};
export const whenOutdated = action => { askAgain = action; };

let catcher = null;
let resting = 0;

function selected() {
    const selection = document.getSelection();
    if (!settings().enabled || !selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    const parent = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    const place = parent?.closest('#chat .mes[mesid] :is(.mes_text, .nrt-from)');
    if (!place) return null;
    const message = ctx().chat[Number(place.closest('.mes').getAttribute('mesid'))];
    const record = recordOf(message);
    if (record?.direction !== 'in') return null;
    const piece = range.cloneContents();
    piece.querySelectorAll('.nrt-fn, .custom-nrt-fn').forEach(item => item.remove());
    const text = piece.textContent.replace(/\s+/g, ' ').trim();
    if (!text || text.length > 60 || !/\p{L}/u.test(text)) return null;
    const side = place.matches('.nrt-from') || record.view === 'original' ? 'source' : 'target';
    return { message, text, side, box: range.getBoundingClientRect() };
}

function offer() {
    const found = selected();
    if (!found) return void (catcher.hidden = true);
    catcher.hidden = false;
    const { width, height } = catcher.getBoundingClientRect();
    const { box } = found;
    // Below the words: phones put their own menu above.
    const top = box.bottom + 10 + height < innerHeight ? box.bottom + 10 : box.top - height - 10;
    catcher.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, box.left + box.width / 2 - width / 2))}px`;
    catcher.style.top = `${Math.max(8, top)}px`;
}

/** The small button that follows a selection inside a translated message. */
export function createCatcher() {
    catcher = document.createElement('button');
    catcher.type = 'button';
    catcher.id = 'nrt-catch';
    catcher.textContent = '사전에 넣기';
    catcher.hidden = true;
    document.body.append(catcher);
    // Pressing the button must not clear the selection it is about.
    catcher.addEventListener('pointerdown', event => event.preventDefault());
    catcher.addEventListener('mousedown', event => event.preventDefault());
    catcher.addEventListener('click', () => {
        const found = selected();
        catcher.hidden = true;
        document.getSelection()?.removeAllRanges();
        if (found) catchWord(found.message, found.text, found.side);
    });
    document.addEventListener('selectionchange', () => {
        clearTimeout(resting);
        resting = setTimeout(offer, 250);
    });
    document.getElementById('chat')?.addEventListener('scroll', () => { catcher.hidden = true; }, { passive: true });
}


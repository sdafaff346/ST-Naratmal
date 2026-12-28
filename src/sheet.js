// What unfolds under a message when its hat is pressed: the reply and its translation paired paragraph by paragraph.

import { ctx, settings, speakersOf } from './store.js';
import { another, bare, combine, forgetLevels, isBusy, outdated, recordOf, retakePart, saveEdit, translateMessage } from './messages.js';
import { align, join, outsideFences } from './pairs.js';
import { newWord } from './words.js';
import { markerNumbers, renumber, stripMarkers } from './footnotes.js';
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

/** Wishes that come up all the time. */
const WISHES = ['반말로', '공손하게', '농담 살려서', '담백하게'];
const wishBox = (wish = '', after = '') => `<div class="nrt-wish-line">${field('바라는 점', `<input class="text_pole" data-wish data-swipe-ignore="true" value="${escape(wish)}" placeholder="예: 더 다정하게">`)}${after}</div>
<div class="nrt-chips">${WISHES.map(text => `<button type="button" data-act="chip">${text}</button>`).join('')}</div>`;
const wishOf = ({ element }) => element.querySelector('[data-wish]')?.value.trim() ?? '';

function pairsView({ record, source, now, wish }) {
    const own = record.direction === 'out';
    return `<p class="nrt-hint">${own ? '위는 AI가 읽는 글, 아래는 내가 쓴 글이에요. 내가 쓴 글을 고치면 AI가 읽을 글도 다시 옮겨요.' : `문단마다 원문과 번역이 짝지어 있어요. 번역을 누르면 바로 고칠 수 있어요.${record.footnotes?.length ? ' ⟦n1⟧은 역주 자리예요.' : ''}`}</p>
${own ? '' : `<div class="nrt-wish">${wishBox(wish, button('redo', '전체 다시'))}</div>`}
<ol class="nrt-pairs">${source.parts.map((part, index) => `<li><p class="nrt-from">${escape(part)}</p><textarea class="nrt-to" rows="1" data-part="${index}" data-swipe-ignore="true" aria-label="${index + 1}번째 문단 ${own ? '내가 쓴 글' : '번역'}">${escape(now.parts[index])}</textarea>${!own && source.parts.length > 1 && /\p{L}/u.test(bare(part)) ? `<button type="button" class="nrt-retake" data-act="retake" data-index="${index}"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> <span>이 문단만 다시</span></button>` : ''}</li>`).join('')}</ol>
<div class="nrt-row nrt-keep" hidden>${own ? mainButton('revise', '고친 글 다시 옮기기') : mainButton('save', '고친 번역 저장')}</div>
${notes(record)}`;
}

function askView({ record, wish }) {
    const now = record.style ?? settings().style;
    return `<p>지금 번역 옆에 놓을 번역을 하나 더 받아요. 마음에 드는 문단만 골라 쓸 수 있어요.</p>
<div class="nrt-pair">${field('번역 느낌', `<select class="text_pole" data-ask="style">${options(styleNames, now === 'vivid' ? 'natural' : 'vivid')}</select>`)}${field('모델', `<select class="text_pole" data-ask="profile">${options(modelChoices({ '': '지금 연결된 모델' }, settings().profile), settings().profile)}</select>`)}</div>
${wishBox(wish)}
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
    Object.assign(state, { source: { ...source, text: message.mes }, now, text: state.record.text });
    element.innerHTML = `<div class="nrt-sheet-top"><b>${state.view === 'pairs' ? '문단 짝' : '나란히 고르기'}</b>${button('close', '접기')}</div>${VIEWS[state.view](state)}`;
    paint(element);
    for (const area of element.querySelectorAll('textarea')) grow(area);
}

const tidy = text => outsideFences(text.replace(/\r\n?/g, '\n'), piece => piece.replace(/\n{3,}/g, '\n\n')).trim();
const edited = ({ element, now }) => tidy(join({ parts: [...element.querySelectorAll('[data-part]')].map(area => area.value), gaps: now.gaps }));
const isDirty = state => state.view === 'pairs' && state.element.isConnected && edited(state) !== tidy(join(state.now));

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
        if (state.element.isConnected && recordOf(state.message)) show(state, 'pairs');
        toastr.success(settings().learn ? '저장했어요. 다음 번역부터 이 말맛을 참고해요.' : '저장했어요.', '나랏말');
    },
    revise: async state => {
        const typed = edited(state);
        if (!typed) return void toastr.warning('빈 글로는 바꾸지 않았어요.', '나랏말');
        if (!isBusy(state.message)) await translateMessage(state.message, { force: true, typed });
    },
    chip: (state, target) => {
        const box = state.element.querySelector('[data-wish]');
        const words = box.value.split(',').map(word => word.trim()).filter(Boolean);
        const wish = target.textContent;
        box.value = (words.includes(wish) ? words.filter(word => word !== wish) : [...words, wish]).join(', ');
        state.wish = box.value;
    },
    redo: async (state, target) => {
        if (isBusy(state.message)) return void toastr.info('이미 옮기는 중이에요.', '나랏말');
        target.disabled = true;
        await again(state.message, wishOf(state));
        target.disabled = false;
    },
    retake: async (state, target) => {
        // The same button takes it back while it runs.
        if (state.waiting) return state.taking === target ? void state.waiting.abort() : void toastr.info('한 문단씩 옮겨요. 잠깐만 기다려 주세요.', '나랏말');
        if (isBusy(state.message)) return void toastr.info('이미 옮기는 중이에요.', '나랏말');
        if (isDirty(state)) return void toastr.info('고치던 번역을 먼저 저장하거나 접어 주세요.', '나랏말');
        const mine = state.waiting = new AbortController();
        const { message, element } = state;
        const index = Number(target.dataset.index);
        const label = target.querySelector('span');
        const area = element.querySelector(`[data-part="${index}"]`);
        area.readOnly = true;
        state.taking = target;
        target.closest('li').classList.add('nrt-taking');
        label.textContent = '옮기는 중이에요. 취소';
        try {
            const end = await retakePart(message, index, wishOf(state), mine.signal);
            if (end === 'nothing') toastr.info('이 문단에는 번역할 글이 없어요.', '나랏말');
            else if (end === 'moved') toastr.info('그 사이 글이 바뀌어서 이 문단은 그대로 뒀어요.', '나랏말');
            else element.querySelectorAll('.nrt-pairs > li')[index]?.classList.add('nrt-new');
        } catch (error) {
            if (error.name !== 'AbortError') toastr.error(error.message, '문단을 옮기지 못했어요', { escapeHtml: true });
        } finally {
            if (state.waiting === mine) state.waiting = null;
            target.closest('li')?.classList.remove('nrt-taking');
            label.textContent = '이 문단만 다시';
            area.readOnly = false;
        }
    },
    levels: async (_, target) => {
        target.disabled = true;
        await forgetLevels();
        target.textContent = '지웠어요. 다음 번역부터 새로 정해요';
    },
    get: async state => {
        const value = name => state.element.querySelector(`[data-ask="${name}"]`).value;
        const choice = { style: value('style'), profile: value('profile'), wish: wishOf(state) };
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
export async function again(message, wish = '') {
    const state = open.get(message);
    const unsaved = Boolean(state) && isDirty(state);
    if ((unsaved || recordOf(message)?.manual) && !await ctx().Popup.show.confirm('다시 번역할까요?', unsaved ? '고치던 문단이 아직 저장되지 않았어요. 다시 번역하면 사라져요.' : '직접 고친 번역은 이전 번역에 남아요.', { okButton: '다시 번역', cancelButton: '취소' })) return;
    if (!isBusy(message)) await translateMessage(message, { force: true, wish });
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
        if ('wish' in target.dataset) fresh.wish = target.value;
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
    const same = state.record === recordOf(message);
    // Only the shown side was switched; what is being typed, chosen or waited for stays.
    if (same && state.text === state.record.text) return;
    // One paragraph was done again: what was typed into the others meanwhile stays.
    const old = state.now.parts;
    const typed = same && state.view === 'pairs' ? [...state.element.querySelectorAll('[data-part]')].map(area => area.value).map((value, index) => value === old[index].replace(/\r\n?/g, '\n') ? null : value) : [];
    state.waiting?.abort();
    state.waiting = null;
    show(state, 'pairs');
    if (typed.length !== state.now.parts.length) return;
    for (const [index, value] of typed.entries()) {
        if (value === null) continue;
        const area = state.element.querySelector(`[data-part="${index}"]`);
        // Notes are numbered through the whole text, so the same marker may have a new number now.
        const numbers = markerNumbers(state.now.parts[index]);
        area.value = renumber(value, new Map(markerNumbers(old[index]).map((number, at) => [number, numbers[at] ?? number])));
        grow(area);
    }
    state.element.querySelector('.nrt-keep').hidden = !isDirty(state);
}

export function foldAll() {
    for (const message of [...open.keys()]) shut(message);
}

// ---- picking a word out of the text

/** Pieces of a text that can be tapped, with what lies between them. */
function tokens(text, language) {
    if (typeof Intl.Segmenter !== 'function') return text.split(/([\s"“”.,!?…*]+)/).filter(Boolean).map(piece => ({ piece, word: /[\p{L}\p{N}]/u.test(piece) }));
    return [...new Intl.Segmenter(language, { granularity: 'word' }).segment(text)].map(({ segment, isWordLike }) => ({ piece: segment, word: isWordLike }));
}

const tapRow = (text, side, part) => tokens(stripMarkers(text)).map(({ piece, word }) => word ? `<button type="button" data-side="${side}" data-part="${part}" aria-pressed="false">${escape(piece)}</button>` : escape(piece)).join('');

/** Tapping a word takes it; tapping the word right beside it takes both. */
function tappable(holder, onPick) {
    const picked = {};
    holder.addEventListener('click', ({ target }) => {
        const word = target.closest('button');
        if (!word) return;
        const { side, part } = word.dataset;
        const row = [...word.parentElement.querySelectorAll('button')];
        const at = row.indexOf(word);
        const old = picked[side]?.part === part ? picked[side] : null;
        const now = picked[side] = old && at === old.to + 1 ? { ...old, to: at } : old && at === old.from - 1 ? { ...old, from: at } : { part, from: at, to: at };
        for (const item of holder.querySelectorAll(`button[data-side="${side}"]`)) item.setAttribute('aria-pressed', 'false');
        for (const item of row.slice(now.from, now.to + 1)) item.setAttribute('aria-pressed', 'true');
        const range = document.createRange();
        range.setStartBefore(row[now.from]);
        range.setEndAfter(row[now.to]);
        onPick(side, range.toString().replace(/\s+/g, ' ').trim());
    });
}

/** Shows the message and its translation side by side; a word is tapped in each instead of being selected or typed. */
export async function pickWord(message) {
    const record = recordOf(message);
    if (!record) return;
    const [source, now] = align(message.mes, record.text);
    // In a group the word goes to whoever is speaking here.
    const speakers = speakersOf(message);
    if (speakers.length === 1) desk.member = speakers[0].avatar;
    const start = newWord({});
    const element = dialog(`<h3>사전에 넣기</h3><p class="nrt-hint">원문 낱말과 그 번역을 하나씩 눌러 주세요. 두 낱말이면 바로 옆 낱말도 이어서 눌러요. 뜻을 모르면 AI에게 물어볼 수 있어요.</p>
<ol class="nrt-tokens">${source.parts.map((part, index) => `<li><p>${tapRow(part, 'source', index)}</p><p>${tapRow(now.parts[index], 'target', index)}</p></li>`).join('')}</ol>${wordForm(start)}${bookField(ctx().getCurrentChatId() ? 'character' : 'common')}`);
    tappable(element.querySelector('.nrt-tokens'), (side, text) => { element.querySelector(`[data-field="${side}"]`).value = text; });
    const added = await addWord(element, start, message.mes);
    if (!added) return;
    const { entry, old } = added;
    const wrong = [...outdated().entries()].filter(([, reasons]) => reasons.some(reason => reason.endsWith(` → ${entry.target.split(',')[0].trim()}`))).map(([item]) => item);
    toastr.success(old ? `사전에 있던 ‘${old.source} → ${old.target}’ 대신 넣었어요.` : '사전에 넣었어요.', '나랏말', { escapeHtml: true });
    if (wrong.length) await askAgain(wrong, `‘${entry.target}’로 옮기지 않은 번역이 ${wrong.length}개 있어요.`);
}

/** Set by the panel: asks which of these to translate again. */
let askAgain = async () => {};
export const whenOutdated = action => { askAgain = action; };

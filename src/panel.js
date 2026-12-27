// The settings: a short first page, and a page behind each line of it.

import { KEY, NUMBERS, chatCharacters, chatScope, clamp, ctx, saveChatScope, saveSettings, settings } from './store.js';
import { LANGUAGES, languageLabel } from './language.js';
import { paint, watchTheme } from './theme.js';
import { refreshInputButton } from './input.js';
import { HAT, mascot } from './mascot.js';
import { ICONS, bringOut, outside } from './icons.js';
import { bulkRunning, outdated, ownTurns, recordOf, showAll, stopBulk, translateAgain, translateAll, translated, untranslated } from './messages.js';
import { stripMarkers } from './footnotes.js';
import { BOOKS, ORIGINS, OWN_NEEDED, SWEAR, TYPES, WORD_KINDS, canOpen, clearItems, currentCharacter, desk, draftOwn, editItem, openBook, removeItem, saveBook, scanAll } from './notebook.js';
import { STYLE, button, dialog, escape, field, mainButton, modelChoices, options, pickMessages, pony, popup, styleNames } from './parts.js';
import { openBackup, openRecords, openShare, saveShare, vaultActions, vaultPage } from './vault.js';

const TEXTS = {
    instruction: ['답변 번역 지시문', '예: 지문은 “-다”로 끝내 줘.', 4],
    outInstruction: ['내 글 번역 지시문', '내가 쓴 한국어를 AI에게 보낼 때 써요.', 3],
    banned: ['금지어', '번역에 쓰면 안 되는 말을 한 줄에 하나씩', 3],
    dictionary: ['예전 표기 사전', '낱말로 옮겨 적고 비워 주세요. 비울 때까지 계속 써요.', 3],
};

let root;
/** 'home', one of the settings pages or a notebook. */
let page = 'home';
let progress = '';
let version = '';
/** Parts of a notebook the user folded or unfolded. */
const folds = { words: true, cards: true };

// ---- home

const inChat = () => Boolean(ctx().getCurrentChatId());
const waiting = who => inChat() ? untranslated(who).length : 0;

function headline(count = waiting('char')) {
    if (!settings().enabled) return '꺼져 있어요. 망아지도 쉬는 중이에요.';
    return count ? `옮길 답변이 ${count}개 있어요.` : '옮길 글을 기다리고 있어요.';
}

function workRow(replies = waiting('char')) {
    if (bulkRunning()) return `${button('bulk-stop', '멈추기')}<span class="nrt-progress" role="status">${progress}</span>`;
    const own = waiting('user');
    return `${replies ? mainButton('bulk', `밀린 답변 ${replies}개 옮기기`, 'data-who="char"') : ''}${own ? button('bulk', `내 글 ${own}개 옮기기`, 'data-who="user"') : ''}${replies && own ? button('bulk', '모두 옮기기', 'data-who="all"') : ''}`;
}

function staleNote() {
    const count = inChat() && !bulkRunning() ? outdated().size : 0;
    return count ? `<div class="nrt-alert"><span>서책이 바뀐 뒤 그대로인 번역이 ${count}개 있어요.</span>${button('redo', '골라서 다시 옮기기')}</div>` : '';
}

/** One setting on one line: its name on the left, the control on the right. */
const row = (label, control, hint = '') => `<label class="nrt-check"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span>${control}</label>`;
const choice = (name, map, value) => `<select class="text_pole nrt-value" ${name}>${options(map, value)}</select>`;
const pick = (key, label, map, hint) => row(label, choice(`data-set="${key}"`, map, String(settings()[key])), hint);
const check = (key, label, hint) => row(label, `<input type="checkbox" class="nrt-switch" data-set="${key}"${settings()[key] ? ' checked' : ''}>`, hint);
const group = (title, body) => `<section class="nrt-group">${title ? `<h4>${title}</h4>` : ''}${body}</section>`;
/** A few choices side by side, all of them in sight. */
const segments = (key, label, map) => `<div class="nrt-styles" role="radiogroup" aria-label="${label}">${Object.entries(map).map(([value, name]) => `<label><input type="radio" name="nrt-${key}" data-set="${key}" value="${value}"${settings()[key] === value ? ' checked' : ''}><span>${name}</span></label>`).join('')}</div>`;

function languageRow(name, label, value, first = {}) {
    const known = { ...first, ...LANGUAGES };
    if (!Object.hasOwn(known, value)) known[value] = value;
    return row(label, choice(name, { ...known, '*': '직접 적기…' }, value));
}

/** Inside a chat this speaks about that chat; outside it sets what new chats begin with. */
function languageOf(key, label) {
    if (!inChat()) return languageRow(`data-set="${key}"`, label, settings()[key]);
    return languageRow(`data-lang="${key}"`, label, chatScope().language[key], { '': `기본: ${languageLabel(settings()[key])}` });
}

const icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const SHADES = { auto: '테마와 맞추기', light: '밝게', dark: '어둡게' };
const NOTES = { off: '달지 않기', few: '꼭 필요할 때만', many: '자세히' };

const translators = () => modelChoices({ '': '지금 연결된 모델' }, settings().profile);
const scanners = () => modelChoices({ '': '번역과 같은 모델', current: '지금 연결된 모델' }, settings().helper);

/** A line that opens a page and shows what is chosen there now. */
const door = (next, title, now = '') => `<button type="button" class="nrt-door" data-page="${next}"><b>${title}</b><span>${escape(now)}</span>${icon('chevron-right')}</button>`;

function bookRow(book) {
    const able = canOpen(book);
    const scope = able ? openBook(book) : null;
    const counts = scope ? [scope.words.length && `낱말 ${scope.words.length}`, scope.cards.length && `말씨 ${scope.cards.length}`].filter(Boolean).join(', ') || '비어 있음' : '채팅을 열면 보여요';
    return `<button type="button" class="nrt-door nrt-book" data-page="${book}"${able ? '' : ' disabled'}><i class="nrt-spine nrt-of-${book}" aria-hidden="true"></i><b>${BOOKS[book]}</b><span>${counts}</span>${icon('chevron-right')}</button>`;
}

function homePage() {
    const data = settings();
    const language = inChat() ? chatScope().language : {};
    return `${staleNote()}
<div class="nrt-row nrt-work">${workRow()}</div>
${group('번역 방식', `${segments('style', '번역 방식', styleNames)}<p class="nrt-hint">${STYLE[data.style][1]}</p>`)}
${group('바로 번역', `${check('autoIn', '답변이 도착하면')}${check('autoOut', '내 글을 보낼 때')}`)}
${group('서책', `<p class="nrt-hint">낱말과 말씨를 적어 두는 곳이에요. 서로 다르면 위에 있는 서책부터 따라요.</p>${['chat', 'character', 'common'].map(bookRow).join('')}`)}
${group('설정', `${door('language', '언어', languageLabel(language.target || data.target))}
${door('model', '모델', translators()[data.profile])}
${door('reply', '역주와 다듬기', NOTES[data.footnotes])}
${door('vault', '번역 기록과 백업')}
${door('icons', '아이콘', iconsNow())}
${door('more', '세부 설정')}`)}
${group('화면 색', segments('theme', '화면 색', SHADES))}`;
}

function iconsNow() {
    const out = outside();
    if (!out.length) return '모두 점 세 개 안';
    return out.length > 1 ? `${out.length}개 꺼냄` : `${ICONS[out[0]][2]} 꺼냄`;
}

function iconsPage() {
    const out = outside();
    const line = ([key, [shape, , name]]) => `<label class="nrt-check"><span class="nrt-icon-name"><i class="${shape ? `fa-solid ${shape}` : ''}" aria-hidden="true">${shape ? '' : HAT}</i>${name}</span><input type="checkbox" class="nrt-switch" data-outside="${key}"${out.includes(key) ? ' checked' : ''}></label>`;
    const open = document.body.classList.contains('expandMessageActions') ? '<p class="nrt-hint">지금은 실리태번 설정의 ‘메시지 작업 펼치기’가 켜져 있어서 모두 펼쳐져 보여요.</p>' : '';
    return group('메시지 위에 꺼내 둘 아이콘', `<p class="nrt-hint">켠 것은 메시지 위에 바로 보이고, 끈 것은 점 세 개(…)를 누르면 나와요. 갓 말고는 번역한 글에만 보여요.</p>${open}${Object.entries(ICONS).map(line).join('')}`)
        + group('입력창', check('inputIcon', '번역 아이콘 보이기', '보내기 버튼 옆의 갓이에요. 꺼도 ‘내 글을 보낼 때’ 자동 번역은 그대로 돼요.'));
}

const languagePage = () => `${group(inChat() ? '이 채팅' : '', `${languageOf('target', '내가 읽을 언어')}${languageOf('model', 'AI가 읽을 언어')}`)}
${inChat() ? group('새 채팅의 기본 언어', `${languageRow('data-set="target"', '내가 읽을 언어', settings().target)}${languageRow('data-set="model"', 'AI가 읽을 언어', settings().model)}`) : ''}`;

const spares = () => modelChoices({ '': '쓰지 않기', current: '지금 연결된 모델' }, settings().spare);

function usedPart() {
    const { used } = inChat() ? chatScope() : {};
    if (!used) return '';
    const about = number => number.toLocaleString('ko-KR');
    return group('이 채팅에서 쓴 양', `<p class="nrt-hint">모델을 ${about(used.calls)}번 불렀어요. 보낸 글은 약 ${about(used.sent)}토큰, 받은 글은 약 ${about(used.got)}토큰이에요. 글자 수로 어림한 값이고, 모델이 생각에 쓴 양은 들어 있지 않아요.</p>`);
}

const modelPage = () => group('', `${field('번역', choice('data-set="profile"', translators(), settings().profile))}${field('AI 스캔', choice('data-set="helper"', scanners(), settings().helper), '서책을 채울 때 쓰는 모델이에요.')}${field('예비 모델', choice('data-set="spare"', spares(), settings().spare), '번역 모델이 거절하거나 실패하면 이 모델로 한 번 더 옮겨요.')}`) + usedPart();

const replyPage = () => group('', `${check('review', '한 번 더 다듬기', '시간과 비용이 약 두 배예요.')}
${pick('footnotes', '역주', NOTES)}
${settings().footnotes === 'off' ? '' : pick('footnoteMode', '역주 보는 곳', { tap: '번호를 누르면', below: '문단 바로 아래', end: '글 맨 아래' })}`);

// ---- notebooks

function memberPicker() {
    const members = chatCharacters();
    const now = currentCharacter();
    if (members.length < 2) return '';
    return field('누구의 서책인가요?', `<select class="text_pole" data-member>${members.map(item => `<option value="${escape(item.avatar)}"${item === now ? ' selected' : ''}>${escape(item.name)}</option>`).join('')}</select>`);
}

const fold = (key, title, count, body) => `<details class="nrt-fold" data-fold="${key}"${folds[key] ? ' open' : ''}><summary>${title}${count ? ` <i>${count}</i>` : ''}</summary>${body}</details>`;

function entry(kind, item, title, badges, line) {
    return `<li>
<button type="button" class="nrt-entry" data-act="edit" data-kind="${kind}" data-id="${escape(item.id)}"><b>${escape(title)}</b>${badges}<span>${escape(line)}</span></button>
<input type="checkbox" class="nrt-switch" data-item="${escape(item.id)}"${item.enabled ? ' checked' : ''} aria-label="${escape(title)} 사용">
<button type="button" class="nrt-icon fa-solid fa-xmark" data-act="delete" data-kind="${kind}" data-id="${escape(item.id)}" title="지우기" aria-label="${escape(title)} 지우기"></button></li>`;
}

/** This chat can set the character's notes aside without deleting them. */
const aside = (key, noun) => page !== 'chat' || !currentCharacter() ? '' : `<label class="nrt-check"><span>캐릭터 서책의 ${noun} 쓰지 않기<small>이 채팅에서만 빼요. 적어 둔 것은 그대로 있어요.</small></span><input type="checkbox" class="nrt-switch" data-fresh="${key}"${chatScope().fresh[key] ? ' checked' : ''}></label>`;

function wordsPart(words, busy) {
    return `<p class="nrt-hint">늘 같은 말로 옮길 지명, 조직, 기술이에요. 글에 나온 것만 번역에 써요. 채팅에서 번역문의 낱말을 끌어서 고르면 바로 넣을 수도 있어요.</p>
${aside('words', '낱말')}
<ul class="nrt-entries">${words.map(item => entry('word', item, item.target, item.kind ? `<i>${WORD_KINDS[item.kind]}</i>` : '', [item.source, item.note].filter(Boolean).join('. '))).join('')}</ul>
<div class="nrt-row">${button('new', '낱말 적기', `data-kind="word" ${busy}`)}${words.length ? button('clear', '모두 비우기', `data-kind="word" ${busy}`) : ''}</div>`;
}

function ownButton() {
    const count = ownTurns().length;
    return button('ai-me', count < OWN_NEEDED ? `내 말씨 (내 글 ${count}/${OWN_NEEDED})` : '내 말씨 만들기', desk.job || count < OWN_NEEDED ? 'disabled' : '');
}

function cardsPart(cards, busy) {
    const badges = card => `${card.main ? '<i>주인공</i>' : ''}${card.check ? '<i class="nrt-warn">원작 확인 필요</i>' : ''}${card.swear ? `<i>욕 ${SWEAR[card.swear].replace(/^욕 /, '')}</i>` : ''}`;
    return `<p class="nrt-hint">인물마다 존댓말, 말끝, 사투리, 욕 강도를 적어요. 장면에 나온 인물의 것만 써요.${inChat() ? ' 내 말씨는 내 글이 4개 쌓이면 만들 수 있어요.' : ''}</p>
${aside('cards', '말씨')}
<ul class="nrt-entries">${cards.map(card => entry('card', card, card.koName || card.name, badges(card), card.level || card.tone || '말투를 적어 주세요')).join('')}</ul>
<div class="nrt-row">${button('new', '말씨 적기', `data-kind="card" ${busy}`)}${inChat() ? ownButton() : ''}${cards.length ? button('clear', '모두 비우기', `data-kind="card" ${busy}`) : ''}</div>`;
}

const fixesPart = fixes => `<p class="nrt-hint">번역을 직접 고치면 여기에 모이고, 다음 번역이 그 말맛을 따라요.${page === 'character' ? ' 이 캐릭터의 새 채팅에서도 써요.' : ''} 최근 8개를 참고해요.</p>
<ul class="nrt-entries">${fixes.map((item, index) => `<li><span class="nrt-entry"><s>${escape(item.before)}</s><b>${escape(item.after)}</b></span><button type="button" class="nrt-icon fa-solid fa-xmark" data-act="forget" data-index="${index}" title="지우기" aria-label="${index + 1}번째 고친 문장 지우기"></button></li>`).reverse().join('')}</ul>`;

function botPart(bot) {
    return `<div class="nrt-pair">${field('창작 구분', `<select class="text_pole" data-bot="origin">${options(ORIGINS, bot.origin)}</select>`)}${field('봇 구성', `<select class="text_pole" data-bot="type">${options(TYPES, bot.type)}</select>`)}</div>
${bot.origin === 'fan' ? field('원작 이름', `<input class="text_pole" data-bot="work" value="${escape(bot.work)}" placeholder="작품 제목">`, '원작의 공식 이름 표기와 말투를 참고해요.') : ''}
<p class="nrt-hint">비워 두면 AI 스캔이 알아보고 물어봐요.</p>`;
}

function bookPage() {
    const scope = openBook(page);
    const busy = desk.job ? 'disabled' : '';
    const written = Object.keys(TEXTS).filter(key => scope[key].trim()).length;
    return `${staleNote()}${page === 'character' ? memberPicker() : ''}
${page === 'common' || !currentCharacter() ? '' : `<div class="nrt-row">${mainButton('ai-scan', 'AI 스캔으로 채우기', busy)}</div>`}
<div class="nrt-job" role="status"${desk.job ? '' : ' hidden'}>${pony('run')}<span>${desk.job?.note ?? '자료를 읽는 중이에요'}</span>${button('ai-stop', '취소')}</div>
${fold('words', '낱말', scope.words.length, wordsPart(scope.words, busy))}
${fold('cards', '말씨', scope.cards.length, cardsPart(scope.cards, busy))}
${page !== 'common' && scope.fixes.length ? fold('fixes', '고친 문장', scope.fixes.length, fixesPart(scope.fixes)) : ''}
${fold('texts', '지시문과 금지어', written, Object.entries(TEXTS).filter(([key]) => key !== 'dictionary' || scope.dictionary.trim()).map(([key, [label, hint, rows]]) => field(label, `<textarea class="text_pole" rows="${rows}" data-text="${key}" placeholder="${escape(hint)}">${escape(scope[key])}</textarea>`)).join(''))}
${page === 'character' ? fold('bot', '봇 종류', '', botPart(scope.bot)) : ''}
${fold('share', '파일로 나누기', '', `<p class="nrt-hint">이 서책의 낱말, 말씨, 지시문을 파일로 주고받아요. 내 말씨와 고친 문장은 파일에 넣지 않아요.</p>
<div class="nrt-row">${button('book-save', '서책 파일 받기')}${button('book-open', '서책 불러오기')}<input type="file" accept=".json,application/json" data-share hidden></div>`)}`;
}

// ---- details

const number = key => `<input class="text_pole" type="number" data-set="${key}" min="${NUMBERS[key][0]}" max="${NUMBERS[key][1]}" value="${settings()[key]}">`;

function morePage() {
    return `${group('화면', pick('pony', '망아지', { move: '움직이기', still: '가만히 있기', off: '숨기기' }))}
<section class="nrt-group"><h4>번역</h4>
${check('notes', '속뜻 풀이 남기기', '농담과 슬랭이 왜 통하는지 먼저 풀이하고 옮겨요.')}
${check('scene', '말높이 이어 가기', '누가 누구에게 존댓말이나 반말을 쓰는지 다음 답변에서도 이어 가요.')}
${check('learn', '내가 고친 번역에서 배우기', '고친 문장을 캐릭터 서책에 모아 다음 번역에 참고해요.')}</section>
<section class="nrt-group"><h4>모델에 보내는 양</h4>${field('함께 읽을 앞 대화 수', number('contextCount'), '많을수록 문맥을 잘 알지만 비용이 늘어요.')}
<div class="nrt-pair">${field('응답 길이 (토큰)', number('maxTokens'), '모델이 생각하는 길이도 여기서 빠져요. 끊기면 알아서 늘려 다시 받아요.')}${field('기다리는 시간 (초)', number('timeout'))}</div>
${field('건드리지 않을 태그', `<input class="text_pole" data-set="skipTags" value="${escape(settings().skipTags)}" placeholder="예: status, memo">`, '이 태그 안의 글은 번역하지 않아요. 쉼표로 나눠요.')}</section>`;
}

// ---- frame

function warning() {
    const names = [];
    const builtIn = ctx().extensionSettings.translate?.auto_mode;
    if (builtIn && builtIn !== 'none') names.push('실리태번 기본 번역');
    for (const script of document.querySelectorAll('script[src*="/third-party/"]')) {
        const name = decodeURIComponent(script.src.split('/third-party/')[1]?.split('/')[0] ?? '');
        if (/translat|interpres/i.test(name)) names.push(name);
    }
    return names.length ? `<p class="nrt-alert">다른 번역 확장이 켜져 있어요: ${escape(names.join(', '))}. 번역이 서로 덮일 수 있으니 자동 번역은 하나만 켜 주세요.</p>` : '';
}

const homeTop = () => `<div class="nrt-top">${pony(settings().enabled ? 'calm' : 'idle')}<label class="nrt-check"><span><b>나랏말</b><i class="nrt-version">${version}</i><small>${headline()}</small></span><input type="checkbox" class="nrt-switch" data-set="enabled" aria-label="나랏말 사용"${settings().enabled ? ' checked' : ''}></label></div>${warning()}`;

function innerTop() {
    const title = page === 'character' ? escape(currentCharacter().name) : BOOKS[page] ?? { language: '언어', model: '모델', reply: '역주와 다듬기', vault: '번역 기록과 백업', icons: '아이콘', more: '세부 설정' }[page];
    return `<div class="nrt-title"><button type="button" class="nrt-back" data-page="home" aria-label="처음 화면으로"><span class="fa-solid fa-chevron-left" aria-hidden="true"></span></button>${Object.hasOwn(BOOKS, page) ? `<i class="nrt-spine nrt-of-${page}" aria-hidden="true"></i>` : ''}<b>${title}</b></div>`;
}

export function refreshPanel() {
    if (!root) return;
    const data = settings();
    if (!STYLE[data.style]) data.style = 'vivid';
    if (Object.hasOwn(BOOKS, page) && !canOpen(page)) page = 'home';
    const pages = { home: homePage, language: languagePage, model: modelPage, reply: replyPage, vault: vaultPage, icons: iconsPage, more: morePage };
    root.querySelector('.nrt-face-small').innerHTML = data.pony === 'off' ? '' : mascot('calm', false);
    root.querySelector('.nrt-content').innerHTML = `${page === 'home' ? homeTop() : innerTop()}<div class="nrt-page">${(pages[page] ?? bookPage)()}</div>`;
    paint(root.querySelector('.nrt-content'));
    refreshInputButton();
}

/** Redraws after work in the background without losing what is being typed. */
function redraw() {
    if (!root) return;
    const typing = root.contains(document.activeElement) && document.activeElement.matches('textarea, input:not([type="checkbox"], [type="radio"])') ? document.activeElement : null;
    const key = typing && ['text', 'bot', 'set'].find(name => typing.dataset[name]);
    const name = key && typing.dataset[key];
    const at = key && typing.type !== 'number' ? [typing.selectionStart, typing.selectionEnd] : null;
    if (key) store(typing);
    refreshPanel();
    const again = key && root.querySelector(`[data-${key}="${name}"]`);
    again?.focus();
    if (again && at) again.setSelectionRange(...at);
}

let counting = 0;
/** Keeps the count right without redrawing the page. Many changes at once are counted once. */
export function refreshCount() {
    clearTimeout(counting);
    counting = setTimeout(recount, 60);
}

function recount() {
    if (!root) return;
    const own = root.querySelector('[data-act="ai-me"]');
    if (own) own.outerHTML = ownButton();
    if (page !== 'home') return;
    const count = waiting('char');
    const row = root.querySelector('.nrt-work');
    if (row && !bulkRunning()) row.innerHTML = workRow(count);
    const line = root.querySelector('.nrt-top small');
    if (line) line.textContent = headline(count);
}

function go(next) {
    const left = page;
    page = next;
    refreshPanel();
    // Coming back lands on the line that was opened; a new page starts at its top.
    const line = next === 'home' && root.querySelector(`.nrt-door[data-page="${left}"]`);
    (line || root.querySelector('.nrt-back'))?.focus({ preventScroll: true });
    (line || root.querySelector('.nrt-content')).scrollIntoView({ block: line ? 'center' : 'start' });
}

// ---- work

async function work(start) {
    if (!settings().enabled) return void toastr.info('나랏말이 꺼져 있어요.', '나랏말');
    if (bulkRunning()) return;
    const running = start(({ done, failed, all }) => {
        progress = `${done + failed + 1}/${all} 옮기는 중`;
        const label = root?.querySelector('.nrt-progress');
        if (label) label.textContent = progress;
    });
    redraw();
    const total = await running;
    redraw();
    if (!total) return;
    const words = `${total.done}개를 옮겼어요.${total.failed ? ` ${total.failed}개는 실패했어요.` : ''}${total.stopped ? ' 중간에 멈췄어요.' : ''}`;
    if (total.failed) toastr.warning(words, '나랏말');
    else toastr.success(words, '나랏말');
}

export const runBulk = (who = 'char') => work(onProgress => translateAll(who, onProgress));

/** Translations to do again; those that no longer fit the notebooks are already ticked. */
export async function askAgain(only, hint = '') {
    const stale = outdated();
    const list = translated().filter(message => recordOf(message).direction === 'in' && (!only || only.includes(message)));
    const chosen = await pickMessages({
        title: '다시 옮길 번역 고르기', ok: '고른 번역 다시 옮기기', noun: '번역', groups: { stale: '서책과 다른 번역', rest: '나머지' },
        hint: `${hint} 서책과 맞지 않는 번역은 미리 골라 뒀어요. 지금 번역은 이전 번역에 남아요. 고른 만큼 AI를 불러요.`.trim(),
        rows: list.map(message => {
            const reasons = stale.get(message);
            const { text, manual } = recordOf(message);
            return { message, text: stripMarkers(text), group: reasons ? 'stale' : 'rest', on: Boolean(reasons), note: reasons ? `바뀐 것: ${reasons.join(', ')}` : manual ? '직접 고친 번역' : '' };
        }).sort((a, b) => Number(b.on) - Number(a.on)),
    });
    if (chosen) await work(onProgress => translateAgain(chosen, onProgress));
}

// ---- events

const REDRAW = new Set(['enabled', 'style', 'footnotes', 'review', 'pony', 'theme', 'profile', 'helper', 'inputIcon']);

async function pickLanguage(value, save) {
    let name = value;
    if (value === '*') {
        const element = dialog(`<h3>언어 직접 적기</h3>${field('언어 이름', '<input class="text_pole" placeholder="예: Scottish English">', '영어로 적으면 모델이 더 잘 알아들어요.')}`);
        name = await popup(element, '저장', { wide: false }).show() ? element.querySelector('input').value.trim() : '';
        if (!name) return refreshPanel();
    }
    save(name);
    refreshPanel();
}

/** Writes one control's value where it belongs. Returns false when there was nothing to write. */
function store(target) {
    const { set, text, bot, item, fresh } = target.dataset;
    if (set) {
        const data = settings();
        if (target.type === 'checkbox') data[set] = target.checked;
        else if (typeof data[set] === 'boolean') data[set] = target.value === 'true';
        else if (NUMBERS[set]) {
            // An emptied box keeps the old number instead of falling to the minimum.
            if (target.value.trim()) data[set] = clamp(set, target.value);
            target.value = data[set];
        } else data[set] = target.value;
        saveSettings();
    } else if (text) openBook(page, true)[text] = target.value;
    else if (bot) openBook('character', true).bot[bot] = target.value.trim();
    else if (fresh) chatScope(true).fresh[fresh] = target.checked;
    else if (item) {
        const { cards, words } = openBook(page, true);
        const found = [...cards, ...words].find(one => one.id === item);
        if (found) found.enabled = target.checked;
    } else return false;
    if (!set) saveBook(page);
    return true;
}

function onChange({ target }) {
    const { set, lang, bot } = target.dataset;
    if ('share' in target.dataset) {
        const [file] = target.files;
        target.value = '';
        if (file) openShare(file, page).then(refreshPanel);
        return;
    }
    if ('records' in target.dataset || 'backup' in target.dataset) {
        const [file] = target.files;
        target.value = '';
        if (file) ('records' in target.dataset ? openRecords : openBackup)(file).then(refreshPanel);
        return;
    }
    if (target.dataset.outside) return bringOut(target.dataset.outside, target.checked);
    if (lang) {
        const { language } = chatScope(true);
        pickLanguage(target.value, value => { language[lang] = value; saveChatScope(); });
        return;
    }
    if (['target', 'model'].includes(set)) {
        pickLanguage(target.value, value => { settings()[set] = value; saveSettings(); });
        return;
    }
    if ('member' in target.dataset) {
        desk.member = target.value;
        refreshPanel();
        return;
    }
    if (!store(target)) return;
    if (['footnotes', 'footnoteMode'].includes(set)) showAll();
    if (REDRAW.has(set)) {
        refreshPanel();
        (root.querySelector(`[data-set="${set}"]:checked`) ?? root.querySelector(`[data-set="${set}"]`))?.focus({ preventScroll: true });
    }
    if (bot === 'origin') refreshPanel();
}

const actions = {
    ...vaultActions,
    bulk: ({ who }) => runBulk(who),
    'bulk-stop': stopBulk,
    redo: () => askAgain(),
    'ai-scan': () => scanAll(page),
    'ai-me': () => draftOwn(page),
    'ai-stop': () => desk.job?.abort(),
    new: ({ kind }) => editItem(kind, page),
    edit: ({ kind, id }) => editItem(kind, page, id),
    delete: ({ kind, id }) => removeItem(kind, page, id),
    clear: ({ kind }) => clearItems(kind, page),
    forget: async ({ index }) => {
        openBook(page, true).fixes.splice(Number(index), 1);
        await saveBook(page);
        refreshPanel();
    },
    'book-save': () => saveShare(page),
    'book-open': () => root.querySelector('[data-share]').click(),
    'records-open': () => root.querySelector('[data-records]').click(),
    'backup-open': () => root.querySelector('[data-backup]').click(),
};

async function onClick(event) {
    const target = event.target.closest('button');
    if (!target) return;
    const { page: next, act } = target.dataset;
    if (next) return go(next);
    try {
        await actions[act]?.(target.dataset);
    } catch (error) {
        console.error('[나랏말]', error);
        toastr.error(error.message, '나랏말', { escapeHtml: true });
    }
    if (vaultActions[act]) refreshPanel();
}

export function createPanel() {
    const holder = document.getElementById('extensions_settings2') ?? document.getElementById('extensions_settings');
    if (!holder || root) return;
    root = document.createElement('div');
    root.id = `${KEY}_settings`;
    root.className = 'nrt';
    root.innerHTML = '<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b class="nrt-name"><span class="nrt-face-small"></span>나랏말</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content nrt-content"></div></div>';
    holder.append(root);
    desk.redraw = redraw;
    desk.progress = note => {
        const label = root.querySelector('.nrt-job span');
        if (label) label.textContent = note;
    };
    watchTheme();
    root.addEventListener('change', onChange);
    root.addEventListener('click', onClick);
    root.addEventListener('toggle', ({ target }) => { if (target.dataset?.fold) folds[target.dataset.fold] = target.open; }, true);
    // The panel is drawn from live data each time it opens.
    root.querySelector('.inline-drawer-toggle').addEventListener('click', refreshPanel);
    refreshPanel();
    fetch(new URL('../manifest.json', import.meta.url), { cache: 'no-cache' }).then(reply => reply.json()).then(manifest => {
        version = `v${escape(manifest.version)}`;
        const label = root.querySelector('.nrt-version');
        if (label) label.textContent = version;
    }).catch(() => { /* The panel works without its number. */ });
}

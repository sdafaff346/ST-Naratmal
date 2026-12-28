// The settings: tabs that are always in sight, with everything in the open on each of them.

import { DEFAULTS, KEY, NUMBERS, chatCharacters, chatScope, clamp, ctx, saveChatScope, saveSettings, settings } from './store.js';
import { LANGUAGES, languageLabel } from './language.js';
import { profiles } from './request.js';
import { paint, watchTheme } from './theme.js';
import { refreshInputButton } from './input.js';
import { HAT, mascot } from './mascot.js';
import { ICONS, bringOut, outside } from './icons.js';
import { bulkRunning, failed, outdated, ownTurns, recordOf, showAll, stopBulk, translateAgain, translateAll, translated, untranslated } from './messages.js';
import { stripMarkers } from './footnotes.js';
import { BOOKS, ORIGINS, OWN_NEEDED, SWEAR, TYPES, WORD_KINDS, canOpen, clearItems, currentCharacter, desk, draftInstruction, draftOwn, editItem, openBook, pasteWords, removeItem, saveBook, scanAll } from './notebook.js';
import { STYLE, button, dialog, escape, field, mainButton, modelChoices, options, pickMessages, pony, popup } from './parts.js';
import { openBackup, openRecords, openShare, saveShare, vaultActions, vaultPage } from './vault.js';

const TEXTS = {
    instruction: ['답변 번역 지시문', '예: 지문은 “-다”로 끝내 줘.', 4],
    outInstruction: ['내 글 번역 지시문', '내가 쓴 한국어를 AI에게 보낼 때 써요.', 3],
    banned: ['금지어', '번역에 쓰면 안 되는 말을 한 줄에 하나씩', 3],
    dictionary: ['예전 표기 사전', '낱말로 옮겨 적고 비워 주세요. 비울 때까지 계속 써요.', 3],
};

let root;
/** One of the tabs, or the notebook that is open. */
let page = 'home';
let lastBook = '';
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

const RECENT = { 0: '밀린 것 모두', 10: '최근 10개만', 20: '최근 20개만', 50: '최근 50개만' };

function workRow(replies = waiting('char')) {
    if (bulkRunning()) return `${button('bulk-stop', '멈추기')}<span class="nrt-progress" role="status">${progress}</span>`;
    const own = waiting('user');
    const most = settings().recent || Infinity;
    const some = count => count > most ? `최근 ${most}` : `${count}`;
    // Worth a choice only when there is more than the smallest one.
    const range = replies + own > 10 ? `<label class="nrt-range"><span>한 번에 옮길 양</span>${choice('data-set="recent"', RECENT, String(settings().recent))}</label>` : '';
    return `${range}${replies ? mainButton('bulk', replies > most ? `최근 답변 ${most}개 옮기기` : `밀린 답변 ${replies}개 옮기기`, 'data-who="char"') : ''}${own ? button('bulk', `내 글 ${some(own)}개 옮기기`, 'data-who="user"') : ''}${replies && own ? button('bulk', replies + own > most ? `답변과 내 글 최근 ${most}개` : '모두 옮기기', 'data-who="all"') : ''}`;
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
const hint = text => `<p class="nrt-hint">${text}</p>`;
const radio = (key, value) => `<input type="radio" name="nrt-${key}" data-set="${key}" value="${value}"${settings()[key] === value ? ' checked' : ''}>`;
/** A few choices side by side, all of them in sight. */
const segments = (key, label, map) => `<div class="nrt-styles" role="radiogroup" aria-label="${label}">${Object.entries(map).map(([value, name]) => `<label>${radio(key, value)}<span>${name}</span></label>`).join('')}</div>`;
/** Choices that need a word of explanation each. */
const picks = (key, label, map) => `<div class="nrt-picks" role="radiogroup" aria-label="${label}">${Object.entries(map).map(([value, [name, tell]]) => `<label>${radio(key, value)}<span><b>${name}</b><small>${tell}</small></span></label>`).join('')}</div>`;

function languageRow(name, label, value, tell = '', first = {}) {
    const known = { ...first, ...LANGUAGES };
    if (!Object.hasOwn(known, value)) known[value] = value;
    return row(label, choice(name, { ...known, '*': '직접 적기…' }, value), tell);
}

/** Inside a chat this speaks about that chat; outside it sets what new chats begin with. */
function languageOf(key, label, tell) {
    if (!inChat()) return languageRow(`data-set="${key}"`, label, settings()[key], tell);
    return languageRow(`data-lang="${key}"`, label, chatScope().language[key], tell, { '': `기본: ${languageLabel(settings()[key])}` });
}

const SHADES = { auto: '테마와 맞추기', light: '밝게', dark: '어둡게' };
const NOTES = { off: '달지 않기', few: '꼭 필요할 때', many: '자세히' };

const translators = () => modelChoices({ '': '지금 연결된 모델' }, settings().profile);
const scanners = () => modelChoices({ '': '번역과 같은 모델', current: '지금 연결된 모델' }, settings().helper);

// ---- the first tab: what everyone needs

const guide = () => `<section class="nrt-group nrt-guide"><h4>처음이세요? 이렇게 써요</h4>
<ol><li><b>번역할 모델을 골라요</b><small>바로 아래에 있어요. 그대로 두면 지금 채팅에 쓰는 모델이 번역해요.</small></li>
<li><b>${settings().autoIn ? '답변을 받아 봐요' : '바로 번역을 켜요'}</b><small>${settings().autoIn ? '새 답변이 오면' : '아래 ‘답변이 오면 바로’를 켜면 새 답변이'} 알아서 번역돼요.</small></li>
<li><b>메시지의 점 세 개(…)를 눌러 봐요</b><small>갓${HAT}을 누르면 옛 메시지도 번역하고, 번역한 글은 펼쳐서 고쳐요.</small></li></ol>
<div class="nrt-row">${button('guide-off', '알겠어요, 그만 보기')}</div></section>`;

function homePage() {
    const data = settings();
    return `${staleNote()}
<div class="nrt-row nrt-work">${workRow()}</div><div class="nrt-trouble">${troubleNote()}</div>
${data.guide ? guide() : ''}
${group('번역할 모델', `${choice('data-set="profile" aria-label="번역할 모델"', translators(), data.profile)}
${hint(profiles().length ? '실리태번의 커넥션 프로필에 저장한 모델이 나와요. 채팅 모델과 달라도 돼요.' : '다른 모델도 고르고 싶으면, 실리태번 위쪽 플러그 아이콘의 ‘Connection Profiles’에 연결을 저장해 주세요. 그러면 여기에 나와요.')}`)}
${group('언제 번역할까요?', `${check('autoIn', '답변이 오면 바로', '끄면 메시지의 갓을 누를 때만 번역해요.')}${check('autoOut', '내 글을 보낼 때 바로', '내가 쓴 글을 AI가 읽을 언어로 바꿔 보내요. 화면에는 내가 쓴 글이 보여요.')}`)}
${group('언어', `${languageOf('target', '내가 읽을 언어', '답변을 이 언어로 옮겨요.')}${languageOf('model', 'AI가 읽을 언어', '내 글을 이 언어로 옮겨요.')}${inChat() ? hint('이 채팅에만 적용돼요. 새 채팅의 기본 언어는 ‘세부’에서 바꿔요.') : ''}`)}
${group('번역 느낌', picks('style', '번역 느낌', STYLE))}
${group('역주', `${hint('낯선 말이나 말장난을 짧게 풀어 주는 설명이에요.')}${segments('footnotes', '역주', NOTES)}
${data.footnotes === 'off' ? '' : pick('footnoteMode', '보는 곳', { tap: '번호를 누르면', below: '문단 바로 아래', end: '글 맨 아래' })}`)}
${data.guide ? '' : `<div class="nrt-row">${button('guide-on', '처음 쓰는 법 보기')}</div>`}`;
}

// ---- how things look

function lookPage() {
    const out = outside();
    const line = ([key, [shape, , name, tell]]) => `<label class="nrt-check"><span class="nrt-icon-name"><i class="${shape ? `fa-solid ${shape}` : ''}" aria-hidden="true">${shape ? '' : HAT}</i><span>${name}<small>${tell}</small></span></span><input type="checkbox" class="nrt-switch" data-outside="${key}"${out.includes(key) ? ' checked' : ''}></label>`;
    const open = document.body.classList.contains('expandMessageActions') ? hint('지금은 실리태번 설정의 ‘메시지 작업 펼치기’가 켜져 있어서 모두 펼쳐져 보여요.') : '';
    return `${group('화면 색', `${segments('theme', '화면 색', SHADES)}${hint('‘테마와 맞추기’는 실리태번 테마의 색을 따라가요.')}`)}
${group('메시지 아이콘', `${hint('모두 메시지 오른쪽 위의 점 세 개(…) 안에 있어요. 켜면 밖으로 나와서 한 번에 눌러요. 갓 말고는 번역한 글에만 보여요.')}${open}${Object.entries(ICONS).map(line).join('')}`)}
${group('입력창', check('inputIcon', '번역 아이콘 보이기', '보내기 버튼 옆의 갓이에요. 누르면 쓰던 글을 AI가 읽을 언어로 바꾸고, 다시 누르면 되돌려요.'))}
${group('망아지', segments('pony', '망아지', { move: '움직이기', still: '가만히', off: '숨기기' }))}`;
}

// ---- finer things

const spares = () => modelChoices({ '': '쓰지 않기', current: '지금 연결된 모델' }, settings().spare);

function usedPart() {
    const { used } = inChat() ? chatScope() : {};
    if (!used) return '';
    const about = number => number.toLocaleString('ko-KR');
    return group('이 채팅에서 쓴 양', `<p class="nrt-hint">모델을 ${about(used.calls)}번 불렀어요. 보낸 글은 약 ${about(used.sent)}토큰, 받은 글은 약 ${about(used.got)}토큰이에요. 글자 수로 어림한 값이고, 모델이 생각에 쓴 양은 들어 있지 않아요.</p>`);
}

// ---- notebooks

function memberPicker() {
    const members = chatCharacters();
    const now = currentCharacter();
    if (members.length < 2) return '';
    return field('누구의 서책인가요?', `<select class="text_pole" data-member>${members.map(item => `<option value="${escape(item.avatar)}"${item === now ? ' selected' : ''}>${escape(item.name)}</option>`).join('')}</select>`);
}

const fold = (key, title, count, tell, body) => `<details class="nrt-fold" data-fold="${key}"${folds[key] ? ' open' : ''}><summary><span>${title}${count ? ` <i>${count}</i>` : ''}<small>${tell}</small></span></summary>${body}</details>`;
const none = (items, example) => items.length ? '' : `<p class="nrt-none">${example}</p>`;

function entry(kind, item, title, badges, line) {
    return `<li>
<button type="button" class="nrt-entry" data-act="edit" data-kind="${kind}" data-id="${escape(item.id)}"><b>${escape(title)}</b>${badges}<span>${escape(line)}</span></button>
<input type="checkbox" class="nrt-switch" data-item="${escape(item.id)}"${item.enabled ? ' checked' : ''} aria-label="${escape(title)} 사용">
<button type="button" class="nrt-icon fa-solid fa-xmark" data-act="delete" data-kind="${kind}" data-id="${escape(item.id)}" title="지우기" aria-label="${escape(title)} 지우기"></button></li>`;
}

/** This chat can set the character's notes aside without deleting them. */
const aside = (key, noun) => page !== 'chat' || !currentCharacter() ? '' : `<label class="nrt-check"><span>캐릭터 서책의 ${noun} 쓰지 않기<small>이 채팅에서만 빼요. 적어 둔 것은 그대로 있어요.</small></span><input type="checkbox" class="nrt-switch" data-fresh="${key}"${chatScope().fresh[key] ? ' checked' : ''}></label>`;

function wordsPart(words, busy) {
    return `${none(words, '아직 비어 있어요. 예: Night Oven → 밤의 화덕')}
${aside('words', '낱말')}
<ul class="nrt-entries">${words.map(item => entry('word', item, item.target, item.kind ? `<i>${WORD_KINDS[item.kind]}</i>` : '', [item.source, item.note].filter(Boolean).join('. '))).join('')}</ul>
<div class="nrt-row">${button('new', '낱말 적기', `data-kind="word" ${busy}`)}${button('paste', '여러 개 붙여넣기', busy)}${words.length ? button('clear', '모두 비우기', `data-kind="word" ${busy}`) : ''}</div>`;
}

function ownButton() {
    const count = ownTurns().length;
    return button('ai-me', count < OWN_NEEDED ? `내 말씨 (내 글 ${count}/${OWN_NEEDED})` : '내 말씨 만들기', desk.job || count < OWN_NEEDED ? 'disabled' : '');
}

function cardsPart(cards, busy) {
    const badges = card => `${card.main ? '<i>주인공</i>' : ''}${card.check ? '<i class="nrt-warn">원작 확인 필요</i>' : ''}${card.swear ? `<i>욕 ${SWEAR[card.swear].replace(/^욕 /, '')}</i>` : ''}`;
    return `${none(cards, '아직 비어 있어요. 예: 메이블은 손님에게 해요체, 동생에게 반말')}
${aside('cards', '말씨')}
<ul class="nrt-entries">${cards.map(card => entry('card', card, card.koName || card.name, badges(card), card.level || card.tone || '말투를 적어 주세요')).join('')}</ul>
<div class="nrt-row">${button('new', '말씨 적기', `data-kind="card" ${busy}`)}${inChat() ? ownButton() : ''}${cards.length ? button('clear', '모두 비우기', `data-kind="card" ${busy}`) : ''}</div>${inChat() ? hint(`‘내 말씨’는 내가 쓴 글을 보고 만들어요. 내 글이 ${OWN_NEEDED}개 쌓이면 눌러요.`) : ''}`;
}

const fixesPart = fixes => `<p class="nrt-hint">번역을 직접 고치면 여기에 모이고, 다음 번역이 그 말맛을 따라요.${page === 'character' ? ' 이 캐릭터의 새 채팅에서도 써요.' : ''} 최근 8개를 참고해요.</p>
<ul class="nrt-entries">${fixes.map((item, index) => `<li><span class="nrt-entry"><s>${escape(item.before)}</s><b>${escape(item.after)}</b></span><button type="button" class="nrt-icon fa-solid fa-xmark" data-act="forget" data-index="${index}" title="지우기" aria-label="${index + 1}번째 고친 문장 지우기"></button></li>`).reverse().join('')}</ul>`;

function botPart(bot) {
    return `<div class="nrt-pair">${field('창작 구분', `<select class="text_pole" data-bot="origin">${options(ORIGINS, bot.origin)}</select>`)}${field('봇 구성', `<select class="text_pole" data-bot="type">${options(TYPES, bot.type)}</select>`)}</div>
${bot.origin === 'fan' ? field('원작 이름', `<input class="text_pole" data-bot="work" value="${escape(bot.work)}" placeholder="작품 제목">`, '원작의 공식 이름 표기와 말투를 참고해요.') : ''}
<p class="nrt-hint">비워 두면 ‘낱말과 말씨 채우기’를 할 때 알아보고 물어봐요.</p>`;
}

/** The three notebooks side by side; the open one is marked. */
function shelf() {
    const book = key => {
        const able = canOpen(key);
        const scope = able ? openBook(key) : null;
        const counts = !able ? '채팅을 열면 써요' : [scope.words.length && `낱말 ${scope.words.length}`, scope.cards.length && `말씨 ${scope.cards.length}`, scope.instruction.trim() && '지시문'].filter(Boolean).join(', ') || '비어 있음';
        return `<button type="button" class="nrt-book" data-page="${key}"${able ? '' : ' disabled'}${page === key ? ' aria-current="true"' : ''}><i class="nrt-spine nrt-of-${key}" aria-hidden="true"></i><b>${BOOKS[key]}</b><small>${counts}</small></button>`;
    };
    return `<div class="nrt-shelf">${['chat', 'character', 'common'].map(book).join('')}</div>`;
}

const BOOK_TELL = {
    chat: () => '이 채팅에서만 써요. 다른 서책과 내용이 다르면 여기 적은 것을 따라요.',
    character: () => `${escape(currentCharacter().name)}의 모든 채팅에서 써요.`,
    common: () => '모든 캐릭터, 모든 채팅에서 써요.',
};

function textsPart(scope) {
    return Object.entries(TEXTS).filter(([key]) => key !== 'dictionary' || scope.dictionary.trim()).map(([key, [label, sample, rows]]) => {
        // A long instruction opens tall enough to be read.
        const tall = Math.min(14, Math.max(rows, scope[key].split('\n').length));
        return field(label, `<textarea class="text_pole" rows="${tall}" data-text="${key}" placeholder="${escape(sample)}">${escape(scope[key])}</textarea>`);
    }).join('');
}

function bookPage() {
    const scope = openBook(page);
    const busy = desk.job ? 'disabled' : '';
    const written = Object.keys(TEXTS).filter(key => scope[key].trim()).length;
    const scannable = page !== 'common' && currentCharacter();
    return `${staleNote()}<section class="nrt-group">${hint('이름이나 말투가 번역할 때마다 달라지지 않게 적어 두는 수첩이에요. 어디에서 쓸지에 따라 세 권이 있어요.')}${shelf()}
<p class="nrt-tell">${BOOK_TELL[page]()}</p>${page === 'character' ? memberPicker() : ''}
${scannable ? `<div class="nrt-row">${mainButton('ai-scan', '낱말과 말씨 채우기', busy)}${mainButton('ai-guide', '번역 지시문 쓰기', busy)}</div>${hint('AI가 캐릭터 설명, 로어북, 대화를 읽고 대신 써 줘요. 보고 나서 저장할지 정해요.')}` : ''}
<div class="nrt-job" role="status"${desk.job ? '' : ' hidden'}>${pony('run')}<span>${desk.job?.note ?? '자료를 읽는 중이에요'}</span>${button('ai-stop', '취소')}</div></section>
${fold('words', '낱말', scope.words.length, '이름은 늘 같은 말로, 속어는 문장에 맞게 옮겨요. 메시지의 책 아이콘으로도 넣어요.', wordsPart(scope.words, busy))}
${fold('cards', '말씨', scope.cards.length, '인물마다 존댓말, 말끝, 사투리, 욕 강도를 정해요.', cardsPart(scope.cards, busy))}
${page !== 'common' && scope.fixes.length ? fold('fixes', '고친 문장', scope.fixes.length, '내가 고친 번역을 다음 번역이 따라 해요.', fixesPart(scope.fixes)) : ''}
${fold('texts', '지시문과 금지어', written, '번역할 때 지킬 것과 쓰지 말 말을 적어요.', textsPart(scope))}
${page === 'character' ? fold('bot', '봇 종류', '', '원작이 있는 봇이면 공식 이름과 말투를 참고해요.', botPart(scope.bot)) : ''}
${fold('share', '파일로 나누기', '', '이 서책을 다른 사람과 주고받아요.', `${hint('낱말, 말씨, 지시문이 들어가요. 내 말씨와 고친 문장은 넣지 않아요.')}
<div class="nrt-row">${button('book-save', '서책 파일 받기')}${button('book-open', '서책 불러오기')}<input type="file" accept=".json,application/json" data-share hidden></div>`)}`;
}

// ---- details

const number = key => `<input class="text_pole" type="number" data-set="${key}" min="${NUMBERS[key][0]}" max="${NUMBERS[key][1]}" value="${settings()[key]}">`;

function morePage() {
    return `${group('번역을 더 좋게', `${check('review', '한 번 더 다듬기', '밋밋해진 농담과 말투를 고쳐요. 시간과 비용이 약 두 배예요.')}
${check('notes', '속뜻 풀고 여러 번 써 보기', '농담과 슬랭의 뜻을 먼저 풀고, 어려운 문장은 두 가지로 써 본 뒤 나은 쪽으로 옮겨요. 끄면 답이 짧아져요.')}
${check('scene', '말높이 이어 가기', '누가 누구에게 존댓말이나 반말을 쓰는지 기억해요.')}
${check('learn', '내가 고친 번역에서 배우기', '고친 문장을 캐릭터 서책에 모아 다음 번역에 참고해요.')}`)}
${group('다른 모델도 쓰기', `${field('예비 모델', choice('data-set="spare"', spares(), settings().spare), '번역 모델이 거절하거나 실패하면 이 모델로 한 번 더 옮겨요.')}${field('서책을 채울 모델', choice('data-set="helper"', scanners(), settings().helper), '서책의 ‘낱말과 말씨 채우기’, ‘번역 지시문 쓰기’와 낱말의 ‘AI에게 뜻 물어보기’에 써요.')}`)}
${inChat() ? group('새 채팅의 기본 언어', `${languageRow('data-set="target"', '내가 읽을 언어', settings().target)}${languageRow('data-set="model"', 'AI가 읽을 언어', settings().model)}`) : ''}
${group('모델에 보내는 양', `${field('함께 읽을 앞 대화 수', number('contextCount'), '많을수록 문맥을 잘 알지만 비용이 늘어요.')}
${field('응답 길이 (토큰)', number('maxTokens'), '답이 자꾸 끊기면 늘려요. 모델이 생각하는 길이도 여기서 빠져요.')}
${field('기다리는 시간 (초)', number('timeout'), '이 시간이 지나도 답이 없으면 멈춰요.')}
${field('건드리지 않을 태그', `<input class="text_pole" data-set="skipTags" value="${escape(settings().skipTags)}" placeholder="예: status, memo">`, '이 태그 안의 글은 번역하지 않아요. 쉼표로 나눠요.')}`)}
${usedPart()}`;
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

const TABS = { home: '기본', book: '서책', more: '세부', look: '화면', vault: '기록' };

/** The notebook that was open last, or the closest one that can be opened now. */
const nextBook = () => [lastBook, 'character', 'common'].find(book => book && canOpen(book));

function top() {
    const now = Object.hasOwn(BOOKS, page) ? 'book' : page;
    return `<div class="nrt-top">${pony(settings().enabled ? 'calm' : 'idle')}<label class="nrt-check"><span><b>나랏말</b><i class="nrt-version">${version}</i><small>${headline()}</small></span><input type="checkbox" class="nrt-switch" data-set="enabled" aria-label="나랏말 사용"${settings().enabled ? ' checked' : ''}></label></div>${warning()}
<nav class="nrt-tabs" aria-label="나랏말 설정">${Object.entries(TABS).map(([key, name]) => `<button type="button" data-page="${key === 'book' ? nextBook() : key}" data-tab="${key}"${now === key ? ' aria-current="page"' : ''}>${name}</button>`).join('')}</nav>`;
}

export function refreshPanel() {
    if (!root) return;
    const data = settings();
    if (!STYLE[data.style]) data.style = 'vivid';
    if (Object.hasOwn(BOOKS, page) && !canOpen(page)) page = nextBook();
    const pages = { home: homePage, more: morePage, look: lookPage, vault: vaultPage };
    root.querySelector('.nrt-face-small').innerHTML = data.pony === 'off' ? '' : mascot('calm', false);
    root.querySelector('.nrt-content').innerHTML = `${top()}<div class="nrt-page">${(pages[page] ?? bookPage)()}</div>`;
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
/** Which messages could not be translated and why. They may be far up the chat, where nobody sees the line above them. */
function troubleNote() {
    if (!inChat() || bulkRunning()) return '';
    const reasons = new Map();
    for (const { id, why } of failed()) reasons.set(why, [...reasons.get(why) ?? [], id]);
    return [...reasons].map(([why, ids]) => `<div class="nrt-alert"><span><b>${ids.length}개를 옮기지 못했어요 (${ids.slice(0, 8).map(id => `${id}번`).join(', ')}${ids.length > 8 ? ' 등' : ''})</b><br>${escape(why.slice(0, 160))}</span></div>`).join('');
}

/** Keeps the count right without redrawing the page. Many changes at once are counted once. */
export function refreshCount() {
    clearTimeout(counting);
    counting = setTimeout(recount, 60);
}

function recount() {
    if (!root) return;
    const own = root.querySelector('[data-act="ai-me"]');
    if (own) own.outerHTML = ownButton();
    const count = waiting('char');
    const row = root.querySelector('.nrt-work');
    if (row && !bulkRunning()) row.innerHTML = workRow(count);
    const trouble = root.querySelector('.nrt-trouble');
    if (trouble) trouble.innerHTML = troubleNote();
    const line = root.querySelector('.nrt-top small');
    if (line) line.textContent = headline(count);
}

function go(next, from) {
    page = next;
    if (Object.hasOwn(BOOKS, next)) lastBook = next;
    refreshPanel();
    root.querySelector(from === 'book' ? `.nrt-book[data-page="${next}"]` : '.nrt-tabs [aria-current]').focus({ preventScroll: true });
    const content = root.querySelector('.nrt-content');
    if (from !== 'book' && content.getBoundingClientRect().top < 0) content.scrollIntoView({ block: 'start' });
}

// ---- work

const STOPPED = {
    user: '중간에 멈췄어요.',
    moved: '다른 채팅으로 옮겨서 멈췄어요.',
    connection: '모델이 답을 주지 않아서 멈췄어요. 잠시 뒤에 다시 누르면 남은 것부터 이어서 옮겨요.',
    refusals: '모델이 계속 옮기지 못해서 멈췄어요. 다른 모델로 바꿔 보세요.',
};

async function work(start) {
    if (!settings().enabled) return void toastr.info('나랏말이 꺼져 있어요.', '나랏말');
    if (bulkRunning()) return;
    const running = start(({ done, failed: lost, all, wait }) => {
        progress = wait ? `${done}/${all} 옮김. 잠깐 쉬었다가 ${wait}초 뒤에 이어서 해요` : `${done + lost + 1}/${all} 옮기는 중`;
        const label = root?.querySelector('.nrt-progress');
        if (label) label.textContent = progress;
    });
    redraw();
    const total = await running;
    redraw();
    if (!total) return;
    const words = `${total.done}개를 옮겼어요.${total.failed ? ` ${total.failed}개는 실패했어요.` : ''}${total.stopped ? ` ${STOPPED[total.stopped]}` : ''}`;
    if (total.failed || total.stopped) toastr.warning(`${words}${total.failed ? ' 이유는 나랏말 설정의 ‘기본’에 있어요.' : ''}`, '나랏말', { timeOut: 10000 });
    else toastr.success(words, '나랏말');
}

export const runBulk = (who = 'char', count = 0) => work(onProgress => translateAll(who, onProgress, count));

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

const REDRAW = new Set(['enabled', 'autoIn', 'style', 'footnotes', 'review', 'pony', 'theme', 'profile', 'helper', 'inputIcon', 'recent']);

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
        else if (typeof DEFAULTS[set] === 'number' && !NUMBERS[set]) data[set] = Number(target.value) || 0;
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

function showGuide(on) {
    settings().guide = on;
    saveSettings();
    refreshPanel();
    root.querySelector('.nrt-content').scrollIntoView({ block: 'start' });
}

const actions = {
    ...vaultActions,
    bulk: ({ who }) => runBulk(who, settings().recent),
    'bulk-stop': stopBulk,
    'guide-on': () => showGuide(true),
    'guide-off': () => showGuide(false),
    redo: () => askAgain(),
    'ai-scan': () => scanAll(page),
    'ai-guide': () => draftInstruction(page),
    'ai-me': () => draftOwn(page),
    'ai-stop': () => desk.job?.abort(),
    new: ({ kind }) => editItem(kind, page),
    edit: ({ kind, id }) => editItem(kind, page, id),
    paste: () => pasteWords(page),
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
    if (next) return go(next, target.matches('.nrt-book') ? 'book' : 'tab');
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
    desk.unfold = key => { folds[key] = true; };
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

import { KEY, NUMBERS, characterScope, chatCharacters, chatScope, clamp, commonScope, ctx, languages, saveChatScope, saveSettings, settings } from './store.js';
import { LANGUAGES, languageLabel } from './language.js';
import { paint, watchTheme } from './theme.js';
import { refreshInputButton } from './input.js';
import { adoptForeign, applyRecords, clearForeign, countForeign, countRecords, makeRecords, matchRecords, readRecords, wipeRecords } from './records.js';
import { bulkRunning, forgetLevels, ownTurns, recordOf, removeTranslations, restore, saveEdit, showAll, stopBulk, translateAll, translateMessage, translated, untranslated } from './messages.js';
import { CARD_FIELDS, cardNames, newCard, sameCard, useCharMacro, withNames } from './cards.js';
import { newWord, sameWord } from './words.js';
import { analyse, analyseUser, findWords, scan, scanMaterial } from './analysis.js';
import { applyBackup, countBackup, makeBackup, readBackup } from './backup.js';
import { profiles } from './request.js';
import { mascot } from './mascot.js';
import { stripMarkers } from './footnotes.js';

const FREEDOM = {
    1: ['말뜻 그대로', '원문의 표현과 문장 단위를 바짝 따라가요. 비유도 되도록 그대로 살려요.'],
    2: ['말뜻에 가깝게', '원문을 따라가되, 어색하거나 오해할 곳만 풀어요.'],
    3: ['균형', '내용과 말맛을 지키면서 한국어답게 문장을 다시 짜요.'],
    4: ['의역에 가깝게', '자연스러움을 먼저 봐요. 비유도 통하는 표현으로 바꿔요.'],
    5: ['과감한 의역', '한국 작가가 처음부터 쓴 것처럼 옮겨요. 문장 모양이 많이 달라질 수 있어요.'],
};
const ORIGINS = { '': '정하지 않음', original: '1차 창작', fan: '2차 창작' };
const TYPES = { '': '정하지 않음', single: '1인봇', multi: '다인봇', sim: '시뮬레이션봇', rpg: 'RPG봇' };
const FIELD_UI = {
    name: ['이름', '1인봇은 {{char}}, 그 밖에는 원문 이름', 1],
    koName: ['번역할 때 쓸 이름', '비우면 알아서 옮겨요', 1],
    aliases: ['다른 이름·별명', '쉼표로 나눠 적어요', 1],
    level: ['존댓말·반말', '예: 해요체 to customers, 반말 to brother', 2],
    endings: ['말끝', '예: often -거든, -잖아', 2],
    dialect: ['사투리·억양', '예: Busan dialect, stronger when angry', 2],
    habits: ['말버릇', '예: starts with “아니 근데”', 2],
    address: ['상대를 부르는 말', '예: regulars → 사장님, brother → 야', 2],
    tone: ['말투 분위기', '예: blunt but caring', 2],
    swear: ['욕 강도', '이 인물에게만 적용돼요. 다정하거나 진지한 대사에는 욕을 넣지 않아요.', 1],
    swearStyle: ['욕 스타일', '예: 찰지고 능글맞게, 비꼬듯, 짧게 툭툭', 1],
    examples: ['예시 대사', '이 인물이 할 법한 말을 1~2줄. 한국어로 써도 돼요', 3],
};
const SWEAR = { '': '원문만큼', none: '욕 없이', mild: '순하게', strong: '세게', max: '아주 세게' };
const WORD_KINDS = { '': '정하지 않음', place: '지명', group: '조직', skill: '기술', item: '물건' };
const TEXTS = {
    instruction: ['답변 번역 지시문', '예: 지문은 “-다”로 끝내 줘.', 4],
    outInstruction: ['내 글 번역 지시문', '내가 쓴 한국어를 AI에게 보낼 때 써요.', 3],
    banned: ['금지어', '번역에 쓰면 안 되는 말을 한 줄에 하나씩', 3],
    dictionary: ['표기 사전', '한 줄에 하나씩. 예: Night Oven = 밤의 화덕', 3],
};

let root;
let tab = 'base';
let textScope = 'common';
let cardScope = 'character';
let chosen = '';
let job = null;
let progress = '';
let version = '';
const OWN_NEEDED = 4;
const ERASE = { okButton: '지우기', cancelButton: '취소' };

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const options = (map, value) => Object.entries(map).map(([key, label]) => `<option value="${escape(key)}"${key === value ? ' selected' : ''}>${escape(label)}</option>`).join('');
const check = (key, label, hint = '') => `<label class="nrt-check"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" class="nrt-switch" data-set="${key}"${settings()[key] ? ' checked' : ''}></label>`;
const field = (label, control, hint = '') => `<label class="nrt-field"><span>${label}</span>${control}${hint ? `<small>${hint}</small>` : ''}</label>`;
const choice = (key, label, map, hint = '') => `<label class="nrt-choice"><span>${label}</span><select class="nrt-value" data-set="${key}">${options(map, settings()[key])}</select>${hint ? `<small>${hint}</small>` : ''}</label>`;
const number = (key, min, max) => `<input class="text_pole" type="number" data-set="${key}" min="${min}" max="${max}" value="${settings()[key]}">`;
const segments = (name, map, value) => `<div class="nrt-segments nrt-by-${name}" role="group">${Object.entries(map).map(([key, label]) => `<button type="button" data-${name}="${key}" aria-pressed="${key === value}">${label}</button>`).join('')}</div>`;
const button = (action, label, extra = '') => `<button type="button" class="nrt-button" data-act="${action}" ${extra}>${label}</button>`;
const empty = words => `<div class="nrt-empty">${settings().mascot ? mascot('idle', settings().motion) : ''}<p>${words}</p></div>`;

function currentCharacter() {
    const members = chatCharacters();
    return members.find(item => item.avatar === chosen) ?? members[0];
}

function memberPicker() {
    const members = chatCharacters();
    const now = currentCharacter();
    if (members.length < 2) return now ? `<p class="nrt-now">지금 캐릭터: <b>${escape(now.name)}</b></p>` : '';
    return field('캐릭터', `<select class="text_pole" data-pick="member">${members.map(item => `<option value="${escape(item.avatar)}"${item === now ? ' selected' : ''}>${escape(item.name)}</option>`).join('')}</select>`);
}

const waitingCount = () => ctx().getCurrentChatId() ? untranslated().length : 0;

function bulkRow(waiting = waitingCount()) {
    if (bulkRunning()) return `${button('bulk-stop', '멈추기')}<span class="nrt-progress" role="status">${progress}</span>`;
    const own = ctx().getCurrentChatId() ? untranslated('user').length : 0;
    const one = (who, label, count) => button('bulk', `${label} ${count}개`, `data-who="${who}"${count ? '' : ' disabled'}`);
    return `${one('all', '모두', waiting + own).replace('nrt-button', 'nrt-button nrt-main')}${one('char', 'AI 답변', waiting)}${one('user', '내 글', own)}`;
}

function headline(waiting = waitingCount()) {
    if (!settings().enabled) return '꺼져 있어요. 망아지도 쉬는 중이에요.';
    return waiting ? `옮길 답변 ${waiting}개` : '옮길 글을 기다리고 있어요.';
}

/** Keeps the count right without redrawing what the user is typing in. */
export function refreshCount() {
    if (!root) return;
    const waiting = waitingCount();
    const row = root.querySelector('.nrt-bulk');
    if (row && !bulkRunning()) row.innerHTML = bulkRow(waiting);
    const line = root.querySelector('.nrt-top small');
    if (line) line.textContent = headline(waiting);
    const own = root.querySelector('[data-act="ai-me"]');
    if (own) own.outerHTML = ownButton();
}

/** Work that ends in the background only redraws its own page, so text being typed on another one stays. */
const redraw = (...pages) => pages.includes(tab) ? refreshPanel() : refreshCount();

function languagePick(name, value, first = {}) {
    const known = { ...first, ...LANGUAGES };
    if (!Object.hasOwn(known, value)) known[value] = value;
    return `<select class="nrt-value" ${name}>${options({ ...known, '*': '직접 적기…' }, value)}</select>`;
}

const languageRow = (label, control, hint) => `<label class="nrt-choice"><span>${label}</span>${control}<small>${hint}</small></label>`;

function chatLanguages() {
    if (!ctx().getCurrentChatId()) return '';
    const { language } = chatScope();
    const data = settings();
    return `<h4>이 채팅의 언어</h4>
${languageRow('AI에게 보낼 언어', languagePick('data-lang="model"', language.model, { '': `기본: ${languageLabel(data.model)}` }), '내가 쓴 글을 이 언어로 옮겨요. 다른 채팅은 바뀌지 않아요.')}
${languageRow('내가 읽을 언어', languagePick('data-lang="target"', language.target, { '': `기본: ${languageLabel(data.target)}` }), 'AI의 답변을 이 언어로 옮겨요.')}
<h4 class="nrt-next">모든 채팅</h4>`;
}

function basePage() {
    const data = settings();
    const list = profiles();
    const models = (first, value) => {
        const known = { ...first, ...Object.fromEntries(list.map(item => [item.id, item.name])) };
        return known[value] ? known : { ...known, [value]: '없어진 프로필 (다시 골라 주세요)' };
    };
    return `${chatLanguages()}
${choice('profile', '번역할 모델', models({ '': '지금 연결된 모델' }, data.profile), list.length ? '커넥션 프로필에서 골라요. API 키는 나랏말에 저장하지 않아요.' : '커넥션 프로필을 만들면 채팅과 다른 모델로 번역할 수 있어요.')}
${choice('helper', '도우미 모델', models({ '': '번역할 모델과 같게', current: '지금 연결된 모델' }, data.helper), '말씨 초안, 새 인물 찾기, 봇 종류 물어보기, 사전 초안, AI 스캔에 써요.')}
${check('autoIn', '답변이 오면 자동으로 번역', '꺼도 메시지의 번역 버튼으로 쓸 수 있어요.')}
${check('autoOut', '보낼 때 내 글도 자동으로 번역', '꺼도 입력창 옆 번역 버튼으로 미리 옮겨 볼 수 있어요. 화면에는 내가 쓴 글이 남아요.')}
<div class="nrt-freedom"><div class="nrt-between" id="nrt-freedom-label"><span>번역 방식</span><b>${FREEDOM[data.freedom][0]}</b></div>
<input type="range" min="1" max="5" step="1" value="${data.freedom}" style="--nrt-at:${(data.freedom - 1) * 25}%" data-set="freedom" aria-labelledby="nrt-freedom-label" aria-valuetext="${FREEDOM[data.freedom][0]}">
<div class="nrt-ends"><span>말뜻 그대로</span><span>의역</span></div>
<small>${FREEDOM[data.freedom][1]} 어느 쪽을 골라도 빠뜨리거나 줄이지 않고 세세하게 옮겨요.</small></div>
${choice('humor', '농담과 허세', { bold: '더 웃기고 세게', keep: '원문만큼' }, '웃기거나 으스대거나 화내는 대목에만 써요. 욕 강도는 인물 탭의 말씨에서 한 명씩 정해요.')}
${choice('footnotes', '역주', { off: '달지 않기', few: '꼭 필요할 때만', many: '자세히' }, '모르면 이해하기 어려운 말장난이나 문화를 짧게 풀어 줘요.')}
${data.footnotes === 'off' ? '' : choice('footnoteMode', '역주 보는 방법', { tap: '번호를 누르면 보기', below: '문단 바로 아래', end: '글 맨 아래에 접기', off: '숨기기' })}
<section><h4>한꺼번에 번역</h4>
<div class="nrt-row nrt-bulk">${bulkRow()}</div>
<p class="nrt-hint">아직 번역하지 않은 글만 옮겨요. 내가 한국어로 쓴 글은 화면에 그대로 있고, AI가 읽는 글이 이 채팅의 언어로 바뀌어요.</p></section>`;
}

function textPage() {
    const now = currentCharacter();
    const scope = textScope === 'common' ? commonScope() : textScope === 'character' ? characterScope(now?.avatar) : chatScope();
    const blocked = textScope === 'character' ? !now : textScope === 'chat' ? !ctx().getCurrentChatId() : false;
    const hints = { common: '모든 채팅에 적용돼요.', character: '이 캐릭터의 모든 채팅에 적용돼요. 공통과 다르면 이쪽을 따라요.', chat: '지금 이 채팅에만 적용돼요. 다른 지시문과 다르면 이쪽이 먼저예요.' };
    return `${segments('text', { common: '공통', character: '캐릭터별', chat: '채팅별' }, textScope)}
<p class="nrt-hint">${hints[textScope]} 금지어는 세 곳에 적은 것을 모두 합쳐서 지켜요.</p>
${textScope === 'character' ? memberPicker() : ''}
${blocked ? empty('채팅을 열면 여기에 적을 수 있어요.') : Object.entries(TEXTS).map(([key, [label, hint, rows]]) => field(label, `<textarea class="text_pole" rows="${rows}" data-text="${key}" placeholder="${escape(hint)}">${escape(scope[key])}</textarea>`)).join('')}`;
}

function listRow(kind, item, title, badges, line) {
    return `<li>
<button type="button" class="nrt-card" data-act="${kind}-edit" data-id="${escape(item.id)}"><b>${escape(title)}</b>${badges}<span>${escape(line)}</span></button>
<button type="button" class="nrt-icon fa-solid fa-trash-can" data-act="${kind}-delete" data-id="${escape(item.id)}" title="지우기" aria-label="${escape(title)} 지우기"></button>
<input type="checkbox" class="nrt-switch" data-item-on="${escape(item.id)}"${item.enabled ? ' checked' : ''} aria-label="${escape(title)} 사용"></li>`;
}

function cardList(cards) {
    if (!cards.length) return empty(cardScope === 'chat' ? '이 채팅에만 쓸 말씨가 없어요.' : '아직 적어 둔 말씨가 없어요. 직접 쓰거나 AI에게 초안을 맡겨 보세요.');
    return `<ul class="nrt-cards">${cards.map(card => listRow('card', card, card.koName || card.name, `${card.main ? '<i>주인공</i>' : ''}${card.check ? '<i class="nrt-warn">원작 확인 필요</i>' : ''}${card.swear ? `<i>욕 ${SWEAR[card.swear].replace(/^욕 /, '')}</i>` : ''}`, card.level || card.tone || '말투를 적어 주세요')).join('')}</ul>`;
}

/** In a chat the character's list can be set aside without deleting it. */
const freshSwitch = (key, noun) => cardScope !== 'chat' ? '' : `<label class="nrt-check"><span>캐릭터 ${noun} 쓰지 않기<small>이 채팅만 비운 채로 새로 시작해요. 캐릭터에 저장한 것은 그대로 있어요.</small></span><input type="checkbox" class="nrt-switch" data-fresh="${key}"${chatScope().fresh[key] ? ' checked' : ''}></label>`;

function ownButton() {
    const count = ownTurns().length;
    return button('ai-me', count < OWN_NEEDED ? `내 말씨 (내 글 ${count}/${OWN_NEEDED})` : '내 말씨 만들기', job || count < OWN_NEEDED ? 'disabled' : '');
}

const jobRow = () => `<div class="nrt-job" role="status" ${job ? '' : 'hidden'}>${settings().mascot ? mascot('run', settings().motion) : ''}<span>${job?.note ?? '자료를 읽는 중이에요'}</span>${button('ai-stop', '취소')}</div>`;

const scanRow = busy => `<div class="nrt-row">${button('ai-scan', '말씨와 낱말 AI 스캔', busy).replace('nrt-button', 'nrt-button nrt-main')}</div>`;

function wordsPage() {
    if (!currentCharacter()) return empty('캐릭터 채팅을 열면 사전을 만들 수 있어요.');
    const { words } = scopeForCards();
    const busy = job ? 'disabled' : '';
    return `${memberPicker()}
<p class="nrt-hint">지명, 조직, 기술처럼 늘 같은 말로 옮길 낱말을 모아요. 옮기는 글에 나온 낱말만 번역에 써요.</p>
${segments('cards', { character: '이 캐릭터', chat: '이 채팅만' }, cardScope)}
${freshSwitch('words', '사전')}
${words.length ? `<ul class="nrt-cards">${words.map(word => listRow('word', word, word.target, word.kind ? `<i>${WORD_KINDS[word.kind]}</i>` : '', [word.source, word.note].filter(Boolean).join(' · '))).join('')}</ul>`
        : empty(cardScope === 'chat' ? '이 채팅에만 쓸 낱말이 없어요.' : '사전이 비어 있어요. 직접 쓰거나 AI에게 초안을 맡겨 보세요.')}
${scanRow(busy)}
<div class="nrt-row">${button('word-new', '직접 쓰기', busy)}${button('ai-words', 'AI 초안', busy)}${words.length ? button('word-clear', '모두 비우기', busy) : ''}</div>
<p class="nrt-hint">AI 초안을 누르면 캐릭터 설명과 최근 대화가 도우미 모델로 한 번 전송돼요. 저장을 누르기 전에는 바뀌지 않아요. 지시문 탭의 표기 사전과 겹치면 여기 적은 말을 따라요.</p>
${jobRow()}`;
}

function peoplePage() {
    const now = currentCharacter();
    if (!now) return empty('캐릭터 채팅을 열면 봇 종류와 말씨를 정할 수 있어요.');
    const { bot } = characterScope(now.avatar);
    const cards = scopeForCards().cards;
    const busy = job ? 'disabled' : '';
    return `${memberPicker()}
<section><h4>봇 종류</h4>
<div class="nrt-pair">${field('창작 구분', `<select class="text_pole" data-bot="origin">${options(ORIGINS, bot.origin)}</select>`, '원작이 있으면 2차')}${field('봇 구성', `<select class="text_pole" data-bot="type">${options(TYPES, bot.type)}</select>`)}</div>
${bot.origin === 'fan' ? field('원작 이름', `<input class="text_pole" data-bot="work" value="${escape(bot.work)}" placeholder="작품 제목">`, '원작의 공식 이름 표기와 말투를 참고해요.') : ''}
<div class="nrt-row">${button('ai-profile', 'AI에게 물어보기', busy)}</div></section>
<section><h4>말씨</h4>
${segments('cards', { character: '이 캐릭터', chat: '이 채팅만' }, cardScope)}
${freshSwitch('cards', '말씨')}
${cardList(cards)}
${scanRow(busy)}
<div class="nrt-row">${button('card-new', '직접 쓰기', busy)}${button('ai-cards', 'AI 초안', busy)}${button('ai-people', '새 인물 찾기', busy)}${ownButton()}${cards.length ? button('card-clear', '모두 비우기', busy) : ''}</div>
<p class="nrt-hint">말씨를 누르면 그 인물의 욕 강도와 스타일도 고를 수 있어요.</p>
<p class="nrt-hint">내 말씨는 이 채팅에 내 글이 4개 쌓이면 만들 수 있고, 내 글을 번역할 때 써요.</p>
<p class="nrt-hint">AI 버튼을 누르면 캐릭터 설명과 최근 대화가 도우미 모델로 한 번 전송돼요. 저장을 누르기 전에는 바뀌지 않아요.</p>
${jobRow()}</section>`;
}

function recordsSection() {
    if (!ctx().getCurrentChatId()) return '';
    const mine = countRecords();
    const other = countForeign();
    const total = mine.char + mine.user;
    return `<section><h4>이 채팅의 번역 기록</h4>
<p class="nrt-hint">나랏말 번역 ${total}개. 파일로 받아 다른 기기나 복사한 채팅으로 옮겨요. 원문이 똑같은 메시지를 찾아 넣어서 순서가 달라도 돼요.</p>
<div class="nrt-row">${button('records-save', '기록 파일 받기', total ? '' : 'disabled')}${button('records-open', '기록 불러오기')}<input type="file" accept=".json,application/json" data-records hidden></div>
<p class="nrt-hint">나랏말 번역만 지우고 원문을 남겨요.</p>
<div class="nrt-row">${button('records-pick', '골라서 지우기', total ? '' : 'disabled')}${button('records-wipe', '모두 지우기', total ? '' : 'disabled')}</div>
<p class="nrt-hint">다른 확장이 남긴 번역 ${other.char + other.user}개. 가져오면 나랏말에서 비교하고 고칠 수 있고, 지우면 원문이 보여요.</p>
<div class="nrt-row">${button('records-adopt', '나랏말로 가져오기', other.char + other.user ? '' : 'disabled')}${button('records-clear', '지우고 원문 보기', other.char + other.user ? '' : 'disabled')}</div></section>`;
}

function morePage() {
    return `${choice('theme', '화면 색', { auto: '실리태번 테마에 맞추기', light: '밝게', dark: '어둡게' }, '테마에 맞추면 배경을 보고 잘 읽히는 글자색을 골라요.')}
<div class="nrt-pair nrt-next">${field('AI에게 보낼 언어 (기본)', languagePick('data-set="model"', settings().model).replace('nrt-value', 'text_pole'), '채팅마다 따로 고르려면 번역 탭에서 정해요.')}${field('내가 읽을 언어 (기본)', languagePick('data-set="target"', settings().target).replace('nrt-value', 'text_pole'), '원문 언어는 알아서 알아봐요.')}</div>
${check('notes', '속뜻 풀이 남기기', '슬랭과 관용구를 먼저 풀이하고 옮겨요. 비교 화면에서 볼 수 있어요.')}
${check('scene', '말높이 이어 가기', '누가 누구에게 존댓말이나 반말을 쓰는지 먼저 적고 옮겨요. 다음 답변에서도 그대로 이어 가요.')}
${check('learn', '내가 고친 번역에서 배우기', '비교 화면에서 고친 문장을 이 채팅의 다음 번역에 참고해요.')}
${check('review', '한 번 더 다듬기', '번역투와 빠진 곳을 다시 살펴요. 시간과 비용이 약 두 배예요.')}
${check('punch', '재미 다듬기', '밋밋해진 농담과 서술만 골라 한 번 더 고쳐요. 요청이 한 번 늘어요.')}
${field('함께 읽을 앞 대화 수', number('contextCount', 0, 10), '많을수록 문맥을 잘 알지만 비용이 늘어요.')}
<div class="nrt-pair">${field('응답 길이 (토큰)', number('maxTokens', 512, 65536), '모델이 생각하는 길이도 여기서 빠져요. 끊기면 알아서 늘려 다시 받아요.')}${field('기다리는 시간 (초)', number('timeout', 20, 900))}</div>
${field('건드리지 않을 태그', `<input class="text_pole" data-set="skipTags" value="${escape(settings().skipTags)}" placeholder="예: status, memo">`, '이 태그 안의 글은 번역하지 않아요. 쉼표로 나눠요.')}
${check('mascot', '망아지 보이기')}${check('motion', '망아지 움직이기')}
${recordsSection()}
<section><h4>백업</h4>
<p class="nrt-hint">설정, 지시문, 말씨, 사전을 파일 하나로 받아요. API 연결은 들어가지 않고, 채팅별로 적은 것은 그 채팅 파일에 이미 들어 있어요.</p>
<div class="nrt-row">${button('backup-save', '백업 파일 받기')}${button('backup-open', '불러오기')}<input type="file" accept=".json,application/json" data-backup hidden></div></section>
<section><h4>초기화</h4>
<p class="nrt-hint">번역 데이터나 설정을 지우고 새로 시작해요. 무엇을 지울지 다음 창에서 골라요.</p>
<div class="nrt-row">${button('reset', '초기화…')}</div></section>`;
}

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

const PAGES = { base: basePage, text: textPage, people: peoplePage, words: wordsPage, more: morePage };

export function refreshPanel() {
    if (!root) return;
    const data = settings();
    data.freedom = Math.min(5, Math.max(1, Math.round(data.freedom) || 3));
    root.querySelector('.nrt-face-small').innerHTML = data.mascot ? mascot('calm', false) : '';
    root.querySelector('.nrt-content').innerHTML = `
<div class="nrt-top">${data.mascot ? mascot(data.enabled ? 'calm' : 'idle', data.motion) : ''}${check('enabled', `<b>나랏말</b><i class="nrt-version">${version}</i>`, headline())}</div>
${warning()}
${segments('tab', { base: '번역', text: '지시문', people: '인물', words: '사전', more: '더보기' }, tab)}
<div class="nrt-page">${PAGES[tab]()}</div>`;
    paint(root.querySelector('.nrt-content'));
    refreshInputButton();
}

function scopeForCards(create = false) {
    return cardScope === 'chat' ? chatScope(create) : characterScope(currentCharacter()?.avatar, create);
}

const saveCards = () => cardScope === 'chat' ? saveChatScope() : saveSettings();

function popup(content, ok, options = {}) {
    const { Popup, POPUP_TYPE } = ctx();
    // The window is put on the page by show(), right after this.
    queueMicrotask(() => content.isConnected && paint(content));
    return new Popup(content, POPUP_TYPE.CONFIRM, '', { okButton: ok, cancelButton: '취소', wide: true, allowVerticalScrolling: true, ...options });
}

function cardForm(card) {
    return `${CARD_FIELDS.map(key => {
        const [label, hint, rows] = FIELD_UI[key];
        if (key === 'swear') return field(label, `<select class="text_pole" data-field="swear">${options(SWEAR, card.swear ?? '')}</select>`, hint);
        return field(label, rows === 1
            ? `<input class="text_pole" data-field="${key}" value="${escape(card[key])}" placeholder="${escape(hint)}">`
            : `<textarea class="text_pole" rows="${rows}" data-field="${key}" placeholder="${escape(hint)}">${escape(card[key])}</textarea>`);
    }).join('')}<p class="nrt-hint">설명을 짧은 영어로 쓰면 토큰을 아껴요. 이름과 말끝은 한국어로 써도 돼요.</p><label class="nrt-check"><span>주인공<small>이름이 안 나와도 말투를 항상 참고해요.</small></span><input type="checkbox" class="nrt-switch" data-field="main"${card.main ? ' checked' : ''}></label>`;
}

function readForm(element) {
    const values = {};
    for (const input of element.querySelectorAll('[data-field]')) values[input.dataset.field] = input.type === 'checkbox' ? input.checked : input.value.trim();
    return values;
}

function dialog(html) {
    const element = document.createElement('div');
    element.className = 'nrt nrt-dialog';
    element.innerHTML = html;
    return element;
}

function wordForm(word) {
    return `${field('원문 낱말', `<input class="text_pole" data-field="source" value="${escape(word.source)}" placeholder="예: Night Oven">`, '다르게도 쓰면 쉼표로 나눠 적어요.')}${field('번역할 말', `<input class="text_pole" data-field="target" value="${escape(word.target)}" placeholder="예: 밤의 화덕">`)}${field('종류', `<select class="text_pole" data-field="kind">${options(WORD_KINDS, word.kind)}</select>`)}${field('뜻이나 설명', `<textarea class="text_pole" rows="2" data-field="note" placeholder="예: 밤에만 여는 빵집">${escape(word.note)}</textarea>`, '번역 모델만 읽고, 번역문에는 나오지 않아요.')}`;
}

const named = card => withNames(card, currentCharacter()?.name, ctx().name1);
const isSingle = () => ctx().groupId ? false : characterScope(currentCharacter()?.avatar).bot.type === 'single';

/** The two lists share their editor and draft window. */
const LISTS = {
    card: {
        key: 'cards', noun: '말씨', form: cardForm, make: newCard, same: (a, b) => sameCard(named(a), named(b)), title: card => card.koName || card.name,
        missing: card => card.name || card.koName ? '' : '이름을 적어 주세요.', edited: { source: 'manual', check: false },
    },
    word: {
        key: 'words', noun: '낱말', form: wordForm, make: newWord, same: sameWord, title: word => `${word.source} → ${word.target}`,
        missing: word => word.source && word.target ? '' : '원문 낱말과 번역할 말을 모두 적어 주세요.', edited: {},
    },
};

/** Keeps the window open, with everything typed, until the needed boxes are filled. */
const checked = find => ({ onClosing: box => {
    const problem = box.result ? find() : '';
    if (problem) toastr.warning(problem, '나랏말');
    return !problem;
} });

async function editItem(kind, id) {
    const list = LISTS[kind];
    const items = scopeForCards(true)[list.key];
    const old = items.find(item => item.id === id);
    const element = dialog(`<h3>${old ? `${list.noun} 고치기` : `새 ${list.noun}`}</h3>${list.form(old ?? list.make(kind === 'card' && isSingle() && !items.some(item => item.name === '{{char}}') ? { name: '{{char}}' } : {}))}`);
    const where = cardScope;
    const missing = () => {
        const values = readForm(element);
        return list.missing(values) || (kind === 'word' && items.some(item => item !== old && list.same(item, values)) ? '이미 사전에 있는 낱말이에요.' : '');
    };
    if (!await popup(element, '저장', checked(missing)).show()) return;
    const values = readForm(element);
    if (old) Object.assign(old, values, list.edited);
    else items.push(list.make(values));
    if (where === 'chat') await saveChatScope();
    else saveSettings();
    refreshPanel();
}

async function clearItems(kind) {
    const { key, noun } = LISTS[kind];
    const items = scopeForCards(true)[key];
    const place = cardScope === 'chat' ? '이 채팅' : escape(currentCharacter().name);
    if (!await ctx().Popup.show.confirm(`${noun}을 모두 비울까요?`.replace('말씨을', '말씨를'), `${place}에 저장한 ${items.length}개를 지워요. 되돌릴 수 없으니 필요하면 더보기 탭에서 먼저 백업하세요.`, ERASE)) return;
    items.length = 0;
    await saveCards();
    refreshPanel();
}

/**
 * Drafts are only stored after the user has looked at them. Existing entries start unticked.
 * @param {{kind: 'card'|'word', drafts: object[], items: object[]}[]} groups
 */
async function reviewDraft(groups, commit, note = '') {
    const only = groups.length === 1 ? groups[0] : null;
    const element = dialog(`<h3>AI가 쓴 초안</h3>${note ? `<p class="nrt-hint">${escape(note)}</p>` : ''}<p class="nrt-hint">쓸 ${only ? LISTS[only.kind].noun : '것'}만 골라 주세요. 이름을 누르면 고칠 수 있어요.</p>
${groups.map(({ kind, drafts, items }, at) => `<section data-group="${at}">${only ? '' : `<h4>${LISTS[kind].noun} ${drafts.length}개</h4>`}${drafts.map((draft, index) => {
        const list = LISTS[kind];
        const exists = items.some(old => list.same(old, draft));
        return `<details class="nrt-draft" data-index="${index}"${only && drafts.length === 1 ? ' open' : ''}><summary><input type="checkbox" class="nrt-use"${exists ? '' : ' checked'} aria-label="${escape(list.title(draft))} 저장"> <b>${escape(list.title(draft))}</b>${exists ? '<i class="nrt-warn">체크하면 있던 것을 바꿔요</i>' : ''}${draft.check ? '<i class="nrt-warn">원작 확인 필요</i>' : ''}</summary>${list.form(draft)}</details>`;
    }).join('')}</section>`).join('')}`);
    const chosenOnes = () => [...element.querySelectorAll('.nrt-draft')].filter(item => item.querySelector('.nrt-use').checked)
        .map(item => ({ ...groups[item.closest('[data-group]').dataset.group], item }));
    const missing = () => chosenOnes().map(({ kind, item }) => LISTS[kind].missing(readForm(item))).find(Boolean) ?? '';
    if (!await popup(element, only ? `고른 ${LISTS[only.kind].noun} 저장` : '고른 것 저장', checked(missing)).show()) return;
    const count = {};
    for (const { kind, drafts, items, item } of chosenOnes()) {
        const list = LISTS[kind];
        const entry = list.make({ ...drafts[Number(item.dataset.index)], ...readForm(item) });
        const at = items.findIndex(old => list.same(old, entry));
        // The AI does not decide this one, so a new draft keeps what the user chose before.
        if (at >= 0 && kind === 'card') for (const key of ['swear', 'swearStyle']) entry[key] ||= items[at][key] ?? '';
        if (at >= 0) items[at] = entry;
        else items.push(entry);
        count[list.noun] = (count[list.noun] ?? 0) + 1;
    }
    await commit();
    const words = Object.entries(count).map(([noun, value]) => `${noun} ${value}개`).join(', ');
    if (words) toastr.success(`${words}를 저장했어요.`, '나랏말');
}

const RANGES = { 30: '최근 메시지 30개', 100: '최근 메시지 100개', 0: '이 채팅 전체' };

/** Reads the card, the lorebook and the chat, and drafts voice notes and words together. */
async function scanAll() {
    const character = currentCharacter();
    if (!character || job) return;
    const chat = ctx().getCurrentChatId();
    const element = dialog(`<h3>말씨와 낱말 AI 스캔</h3>
<p class="nrt-hint">${escape(character.name)}의 설명, 로어북, 대화를 읽고 인물의 말씨와 이 이야기만의 낱말을 찾아요. 이미 저장한 것은 빼고 새것만 찾아요.</p>
<label class="nrt-pick"><input type="checkbox" data-want="cards" checked><span>말씨</span></label>
<label class="nrt-pick"><input type="checkbox" data-want="words" checked><span>낱말</span></label>
${field('읽을 대화', `<select class="text_pole" data-range>${Object.entries(RANGES).sort(([a], [b]) => (Number(a) || 1e9) - (Number(b) || 1e9)).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select>`)}
${field('저장할 곳', `<select class="text_pole" data-place>${options({ character: '이 캐릭터 (모든 채팅에서 써요)', chat: '이 채팅만' }, cardScope)}</select>`)}
<p class="nrt-hint" data-cost aria-live="polite">양을 재는 중이에요.</p>`);
    const range = element.querySelector('[data-range]');
    const wants = () => ({ cards: element.querySelector('[data-want="cards"]').checked, words: element.querySelector('[data-want="words"]').checked });
    const measure = async () => {
        const count = range.value;
        const label = element.querySelector('[data-cost]');
        try {
            const { parts, left } = await scanMaterial(character.avatar, Number(count));
            if (range.value === count) label.textContent = `도우미 모델에 ${parts.length > 1 ? `${parts.length}번에 나눠` : '한 번'} 보내요.${left ? ` 너무 길어서 오래된 메시지 ${left}개는 읽지 않아요.` : ''} 저장을 누르기 전에는 아무것도 바뀌지 않아요.`;
        } catch (error) {
            label.textContent = error.message;
        }
    };
    range.addEventListener('change', measure);
    measure();
    if (!await popup(element, '스캔 시작', { wide: false, ...checked(() => Object.values(wants()).some(Boolean) ? '' : '말씨와 낱말 가운데 하나는 골라 주세요.') }).show()) return;
    if (ctx().getCurrentChatId() !== chat || job) return;
    const want = wants();
    const where = element.querySelector('[data-place]').value;
    const scope = where === 'chat' ? chatScope(true) : characterScope(character.avatar, true);
    const both = key => [...(where === 'chat' && chatScope().fresh[key] ? [] : characterScope(character.avatar)[key]), ...chatScope()[key]];
    const names = card => withNames(card, character.name, ctx().name1);
    const known = both('cards').map(names);
    const mine = job = new AbortController();
    refreshPanel();
    try {
        const { parts } = await scanMaterial(character.avatar, Number(range.value));
        const found = await scan({ parts, cards: known, words: both('words'), want, target: languages().target }, mine.signal, (index, total) => {
            mine.note = `읽는 중이에요 (${index + 1}/${total})`;
            const label = root.querySelector('.nrt-job span');
            if (label) label.textContent = mine.note;
        });
        job = null;
        redraw('people', 'words');
        const hero = card => cardNames(card).some(name => name.toLowerCase() === character.name.toLowerCase());
        const single = !ctx().groupId && (characterScope(character.avatar).bot.type || found.type) === 'single';
        const cards = single && !known.some(hero) && found.cards.some(card => card.main || hero(card)) ? useCharMacro(found.cards, character.name) : found.cards;
        const groups = [{ kind: 'card', drafts: cards, items: scope.cards }, { kind: 'word', drafts: found.words, items: scope.words }].filter(group => group.drafts.length);
        if (!groups.length) return void toastr.info('새로 찾은 말씨나 낱말이 없어요.', '나랏말');
        await reviewDraft(groups, async () => {
            if (where !== 'chat') saveSettings();
            else if (ctx().getCurrentChatId() === chat) await saveChatScope();
            else throw new Error('그 사이 다른 채팅으로 옮겨서 저장하지 못했어요.');
        }, found.failed ? `중간에 멈춰서 앞부분에서 찾은 것만 보여요. ${found.failed}` : '');
    } catch (error) {
        if (error.name !== 'AbortError') toastr.error(error.message, '스캔 실패', { escapeHtml: true });
    } finally {
        if (job === mine) job = null;
        redraw('people', 'words');
    }
}

async function askAi(mode) {
    const character = currentCharacter();
    if (!character || job) return;
    const chat = ctx().getCurrentChatId();
    const where = cardScope;
    const scope = scopeForCards(true);
    const both = key => [...(where === 'chat' && chatScope().fresh[key] ? [] : characterScope(character.avatar)[key]), ...chatScope()[key]];
    const known = both('cards').map(named);
    const mine = job = new AbortController();
    refreshPanel();
    try {
        const result = mode === 'words'
            ? { words: await findWords(character.avatar, both('words'), languages().target, mine.signal) }
            : mode === 'me' ? { cards: await analyseUser(ownTurns(), languages().target, mine.signal) }
                : await analyse(character.avatar, mode, known, languages().target, mine.signal);
        job = null;
        redraw('people', 'words');
        if (mode === 'profile') {
            const words = `${ORIGINS[result.origin]} · ${TYPES[result.type]}${result.work ? `\n원작: ${result.work}` : ''}\n\n${result.reason}`;
            const element = dialog(`<h3>AI는 이렇게 봤어요</h3><p class="nrt-pre">${escape(words)}</p>`);
            if (!await popup(element, '이대로 쓰기', { wide: false }).show()) return;
            Object.assign(characterScope(character.avatar, true).bot, { origin: result.origin, type: result.type, work: result.work });
            saveSettings();
        } else {
            const kind = mode === 'words' ? 'word' : 'card';
            const drafts = mode === 'words' ? result.words : mode === 'people' ? result.cards.filter(card => !known.some(old => sameCard(old, named(card)))) : result.cards;
            const type = ctx().groupId ? 'multi' : characterScope(character.avatar).bot.type || result.type;
            const ready = kind === 'word' || mode === 'me' ? drafts
                : type !== 'single' ? drafts.map(card => withNames(card, character.name, '{{user}}'))
                    : mode === 'cards' && drafts.length ? useCharMacro(drafts, character.name) : drafts;
            if (!drafts.length) {
                toastr.info({ words: '사전에 새로 넣을 낱말이 없어요.', people: '새로 나온 인물이 없어요.', me: '내 글에서 말씨를 찾지 못했어요.' }[mode] ?? 'AI가 인물을 찾지 못했어요.', '나랏말');
                return;
            }
            await reviewDraft([{ kind, drafts: ready, items: scope[LISTS[kind].key] }], async () => {
                if (where !== 'chat') saveSettings();
                else if (ctx().getCurrentChatId() === chat) await saveChatScope();
                else throw new Error('그 사이 다른 채팅으로 옮겨서 저장하지 못했어요.');
            });
        }
    } catch (error) {
        if (error.name !== 'AbortError') toastr.error(error.message, '나랏말', { escapeHtml: true });
    } finally {
        if (job === mine) job = null;
        redraw('people', 'words');
    }
}

export async function runBulk(who = 'char') {
    if (!settings().enabled) {
        toastr.info('나랏말이 꺼져 있어요.', '나랏말');
        return;
    }
    if (bulkRunning()) return;
    const running = translateAll(who, ({ done, failed, all }) => {
        progress = `${done + failed + 1}/${all} 옮기는 중`;
        const label = root?.querySelector('.nrt-progress');
        if (label) label.textContent = progress;
    });
    redraw('base');
    const total = await running;
    redraw('base');
    if (!total) return;
    const words = `${total.done}개를 옮겼어요.${total.failed ? ` ${total.failed}개는 실패했어요.` : ''}${total.stopped ? ' 중간에 멈췄어요.' : ''}`;
    if (total.failed) toastr.warning(words, '나랏말');
    else toastr.success(words, '나랏말');
}

export async function openCompare(message) {
    const record = recordOf(message);
    if (!record) return;
    const outgoing = record.direction === 'out';
    const list = (title, items) => items?.length ? `<section><h4>${title}</h4><ul>${items.map(item => `<li>${item}</li>`).join('')}</ul></section>` : '';
    const element = dialog(`<h3>원문과 비교</h3><div class="nrt-compare-grid">
<div class="nrt-field"><span>${outgoing ? 'AI에게 보낸 글' : '원문'}</span><div class="nrt-source" tabindex="0">${escape(message.mes)}</div></div>
${field(outgoing ? '내가 쓴 글' : '번역 (고칠 수 있어요)', `<textarea class="text_pole nrt-edit"${outgoing ? ' readonly' : ''}>${escape(record.text)}</textarea>`, record.footnotes?.length ? '⟦n1⟧ 같은 표시는 역주 자리예요. 지우면 그 역주도 숨겨져요.' : '')}</div>
${list('속뜻 풀이', record.notes?.map(note => `<b>${escape(note.source)}</b>: ${escape(note.meaning)}${note.used ? ` → ${escape(note.used)}` : ''}`))}
${list('말높이', record.scene?.map(item => `<b>${escape(item.pair)}</b>: ${escape(item.level)}${item.sense ? ` (${escape(item.sense)})` : ''}`))}
${record.scene?.length ? '<div class="nrt-row nrt-levels"><button type="button" class="nrt-button">이 채팅의 말높이 기억 지우기</button></div>' : ''}
${list('역주', record.footnotes?.map((note, index) => `${index + 1}. ${escape(note)}`))}
${record.past?.length ? `<section><h4>이전 번역</h4>${record.past.map((item, index) => `<details class="nrt-draft"><summary>${escape(stripMarkers(item.text).replace(/\s+/g, ' ').replace(/^(.{40}).+/, '$1…'))}${item.manual ? '<i>직접 고침</i>' : ''}</summary><p class="nrt-pre">${escape(stripMarkers(item.text))}</p><button type="button" class="nrt-button" data-past="${index}">이 번역으로 되돌리기</button></details>`).join('')}</section>` : ''}
${outgoing ? '' : `<div class="nrt-row nrt-retry"><select class="text_pole" aria-label="번역 방식">${options(Object.fromEntries(Object.entries(FREEDOM).map(([key, [label]]) => [key, label])), String(record.freedom ?? settings().freedom))}</select><button type="button" class="nrt-button">이 방식으로 다시 번역</button></div>`}`);
    const box = popup(element, outgoing ? '닫기' : '저장', { large: true });
    element.querySelector('.nrt-retry button')?.addEventListener('click', async () => {
        const freedom = Number(element.querySelector('.nrt-retry select').value);
        await box.completeCancelled();
        translateMessage(message, { force: true, freedom });
    });
    element.querySelector('.nrt-levels button')?.addEventListener('click', async ({ target }) => {
        target.disabled = true;
        await forgetLevels();
        target.textContent = '지웠어요. 다음 번역부터 새로 정해요';
    });
    for (const control of element.querySelectorAll('[data-past]')) control.addEventListener('click', async () => {
        await box.completeCancelled();
        await restore(message, Number(control.dataset.past));
    });
    const saved = await box.show();
    const text = element.querySelector('.nrt-edit').value;
    if (saved && !outgoing && text !== record.text.replace(/\r\n?/g, '\n')) {
        if (!text.trim()) toastr.warning('빈 번역은 저장하지 않았어요.', '나랏말');
        else await saveEdit(message, text);
    }
}

export function toggleFootnote(mark, record) {
    const note = record?.footnotes?.[Number(mark.textContent) - 1];
    if (!note) return;
    const block = mark.closest('p, li, blockquote, h1, h2, h3, h4, td, div') ?? mark.parentElement;
    const open = block.nextElementSibling?.classList.contains('nrt-note') ? block.nextElementSibling : null;
    const number = mark.textContent;
    open?.remove();
    if (open?.dataset.number === number) return;
    const line = document.createElement('div');
    line.className = 'nrt-note';
    line.dataset.number = number;
    line.textContent = `${number}. ${note}`;
    if (block.classList.contains('mes_text')) block.append(line);
    else block.after(line);
}

const REDRAW = new Set(['enabled', 'freedom', 'footnotes', 'mascot', 'theme', 'motion', 'profile', 'helper']);

async function pickLanguage(value, save) {
    let name = value;
    if (value === '*') {
        const element = dialog(`<h3>언어 직접 적기</h3>${field('언어 이름', '<input class="text_pole" placeholder="예: Scottish English">', '영어로 적으면 모델이 더 잘 알아들어요.')}`);
        const ok = await popup(element, '저장', { wide: false }).show();
        name = ok ? element.querySelector('input').value.trim() : '';
        if (!name) return refreshPanel();
    }
    save(name);
    refreshPanel();
}

function saveFile(name, content) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const now = new Date();
    link.download = `${name}-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

async function openRecords(input) {
    const [file] = input.files;
    input.value = '';
    if (!file) return;
    try {
        const records = readRecords(await file.text());
        const chat = ctx().getCurrentChatId();
        const { all, fresh, taken } = matchRecords(records);
        if (!fresh && !taken) throw new Error(`파일의 번역 ${all}개 가운데 이 채팅과 원문이 같은 것이 없어요.`);
        const element = dialog(`<h3>번역 기록 불러오기</h3><p class="nrt-pre">파일에 번역 ${all}개가 있어요. 이 채팅에서 새로 채울 글은 ${fresh}개, 이미 번역이 있는 글은 ${taken}개예요.</p>
${field('이미 번역이 있으면', `<select class="text_pole">${options({ keep: '지금 번역 두기', replace: '파일의 번역으로 바꾸기' }, 'keep')}</select>`, '답변 번역을 바꾸면 지금 번역은 비교 창의 이전 번역에 남아요.')}`);
        if (!await popup(element, '불러오기', { wide: false }).show() || ctx().getCurrentChatId() !== chat) return;
        const count = await applyRecords(records, element.querySelector('select').value === 'replace');
        toastr.success(`번역 ${count}개를 넣었어요.`, '나랏말');
    } catch (error) {
        toastr.error(error.message, '나랏말', { escapeHtml: true });
    }
}

const RESETS = {
    records: ['이 채팅의 번역만', '나랏말이 옮긴 번역, 역주, 이전 번역을 지워요.'],
    chat: ['이 채팅의 나랏말 데이터 모두', '번역과 함께 이 채팅에만 적은 언어, 지시문, 말씨, 사전을 지워요.'],
    settings: ['나랏말 설정 모두', '모든 캐릭터의 말씨, 사전, 지시문과 설정을 처음으로 돌려요. 채팅에 있는 번역은 남아요.'],
};

async function reset() {
    const open = ctx().getCurrentChatId();
    const choices = Object.entries(RESETS).filter(([key]) => open || key === 'settings');
    const element = dialog(`<h3>초기화</h3>${choices.map(([key, [label, hint]], index) => `<label class="nrt-pick"><input type="radio" name="nrt-reset" value="${key}"${index ? '' : ' checked'}><span>${label}<small>${hint}</small></span></label>`).join('')}
<p class="nrt-hint">번역을 지우면 내 글은 내가 쓴 말로 돌아가요. 그때부터 AI도 그 글을 읽어요.</p><p class="nrt-hint">되돌릴 수 없어요. 필요하면 먼저 기록 파일이나 백업 파일을 받아 두세요.</p>`);
    if (!await popup(element, '초기화', { wide: false }).show()) return;
    const what = element.querySelector('input:checked').value;
    if (what === 'settings') {
        if (!await ctx().Popup.show.confirm('정말 모든 설정을 지울까요?', '모든 캐릭터에 적어 둔 말씨와 사전도 사라져요.', ERASE)) return;
        ctx().extensionSettings[KEY] = {};
        settings();
        saveSettings();
    } else {
        if (ctx().getCurrentChatId() !== open) return;
        if (what === 'chat') {
            delete ctx().chatMetadata[KEY];
            await saveChatScope();
        }
        await wipeRecords();
    }
    refreshPanel();
    toastr.success('초기화했어요.', '나랏말');
}

const OWN_BACK = '내 글은 내가 쓴 말로 돌아가고, 그때부터 AI도 그 글을 읽어요.';

export async function askRemove(message) {
    const record = recordOf(message);
    if (!record) return;
    const words = record.direction === 'out' ? OWN_BACK : '원문만 남아요.';
    if (!await ctx().Popup.show.confirm('이 번역을 지울까요?', `${words} 이전 번역도 함께 지워지고, 되돌릴 수 없어요.`, ERASE)) return;
    await removeTranslations([message]);
}

async function pickRemove() {
    const chat = ctx().getCurrentChatId();
    const list = translated();
    if (!list.length) return void toastr.info('지금 화면에 보이는 답변에는 번역이 없어요. 넘겨 둔 다른 답변의 번역은 모두 지우기로 지워요.', '나랏말');
    const groups = { in: 'AI 답변', out: '내 글' };
    const of = way => list.filter(message => recordOf(message).direction === way).length;
    const element = dialog(`<h3>지울 번역 고르기</h3><p class="nrt-hint">최근 메시지부터 보여요. 원문은 남고, 지운 번역은 되돌릴 수 없어요.${of('out') ? ` ${OWN_BACK}` : ''}</p>
<div class="nrt-row nrt-groups">${Object.entries(groups).filter(([way]) => of(way)).map(([way, label]) => `<label class="nrt-pick"><input type="checkbox" data-way="${way}"><span>${label} ${of(way)}개 모두</span></label>`).join('')}</div>
<div class="nrt-choose">${list.map((message, index) => {
        const { direction, text } = recordOf(message);
        return `<label class="nrt-pick"><input type="checkbox" data-at="${index}" data-of="${direction}"><span>${escape(stripMarkers(text).replace(/\s+/g, ' ').trim().slice(0, 80))}<small>${ctx().chat.indexOf(message)}번 ${escape(message.name)}</small></span></label>`;
    }).join('')}</div><p class="nrt-hint" aria-live="polite" data-count>고른 번역 0개</p>`);
    const rows = [...element.querySelectorAll('[data-at]')];
    element.addEventListener('change', ({ target }) => {
        if (target.dataset.way) for (const row of rows) if (row.dataset.of === target.dataset.way) row.checked = target.checked;
        for (const all of element.querySelectorAll('[data-way]')) all.checked = rows.every(row => row.dataset.of !== all.dataset.way || row.checked);
        element.querySelector('[data-count]').textContent = `고른 번역 ${rows.filter(row => row.checked).length}개`;
    });
    if (!await popup(element, '고른 번역 지우기', { wide: false }).show() || ctx().getCurrentChatId() !== chat) return;
    const chosen = rows.filter(row => row.checked).map(row => list[row.dataset.at]);
    if (!chosen.length) return void toastr.info('고른 번역이 없어서 지우지 않았어요.', '나랏말');
    const count = await removeTranslations(chosen);
    refreshPanel();
    toastr.success(`번역 ${count}개를 지웠어요.`, '나랏말');
}

async function wipeAll() {
    const chat = ctx().getCurrentChatId();
    const { char, user } = countRecords();
    if (!await ctx().Popup.show.confirm(`이 채팅의 나랏말 번역 ${char + user}개를 모두 지울까요?`, `넘겨 둔 다른 답변의 번역까지 지우고 원문만 남겨요.${user ? ` ${OWN_BACK}` : ''} 되돌릴 수 없으니 필요하면 먼저 기록 파일을 받아 두세요.`, ERASE)) return;
    if (ctx().getCurrentChatId() !== chat) return;
    await wipeRecords();
    refreshPanel();
    toastr.success('이 채팅의 번역을 모두 지웠어요.', '나랏말');
}

async function recordAction(act) {
    if (act === 'records-pick') return pickRemove();
    if (act === 'records-wipe') return wipeAll();
    if (act === 'reset') return reset();
    if (act === 'records-open') return root.querySelector('[data-records]').click();
    if (act === 'records-save') return saveFile('naratmal-records', makeRecords().text);
    if (act === 'records-adopt') {
        toastr.success(`번역 ${await adoptForeign()}개를 가져왔어요.`, '나랏말');
        return;
    }
    const { char, user } = countForeign();
    const chat = ctx().getCurrentChatId();
    const element = dialog(`<h3>다른 확장의 번역 지우기</h3><p>AI 메시지 ${char}개를 원문으로 되돌려요. 나랏말 번역은 그대로 있어요.</p>
${user ? `<label class="nrt-pick"><input type="checkbox"${char ? '' : ' checked'}><span>내 메시지 ${user}개도 지우기<small>내가 한국어로 쓴 글이 사라지고 AI에게 보낸 글만 남을 수 있어요.</small></span></label>` : ''}
<p class="nrt-hint">화면에 보이는 글을 바꾸는 다른 확장의 내용도 함께 지워져요. 되돌릴 수 없어요.</p>`);
    if (!await popup(element, '지우기', { wide: false }).show() || ctx().getCurrentChatId() !== chat) return;
    await clearForeign(Boolean(element.querySelector('input')?.checked));
    toastr.success('다른 확장의 번역을 지웠어요.', '나랏말');
}

async function openBackup(input) {
    const [file] = input.files;
    input.value = '';
    if (!file) return;
    try {
        const backup = readBackup(await file.text());
        const count = countBackup(backup);
        const element = dialog(`<h3>백업 불러오기</h3><p class="nrt-pre">캐릭터 ${count.characters}명, 말씨 ${count.cards}개, 낱말 ${count.words}개가 들어 있어요.</p>
${field('불러오는 방법', `<select class="text_pole">${options({ add: '없는 것만 더하기', replace: '백업한 때로 모두 바꾸기' }, 'add')}</select>`, '더하기는 지금 있는 것을 건드리지 않아요. 모두 바꾸기는 지금 설정, 지시문, 말씨, 사전을 지우고 백업 내용으로 바꿔요. 되돌릴 수 없으니 먼저 지금 것을 백업해 두세요.')}`);
        if (!await popup(element, '불러오기', { wide: false }).show()) return;
        applyBackup(backup, element.querySelector('select').value === 'replace');
        saveSettings();
        refreshPanel();
        toastr.success('백업을 불러왔어요.', '나랏말');
    } catch (error) {
        toastr.error(error.message, '나랏말', { escapeHtml: true });
    }
}

function onChange({ target }) {
    if ('records' in target.dataset) {
        openRecords(target);
        return;
    }
    if ('backup' in target.dataset) {
        openBackup(target);
        return;
    }
    const { set, text, bot, pick: picked, itemOn, lang, fresh } = target.dataset;
    if (lang) {
        const { language } = chatScope(true);
        pickLanguage(target.value, value => { language[lang] = value; saveChatScope(); });
        return;
    }
    if (fresh) {
        chatScope(true).fresh[fresh] = target.checked;
        saveChatScope();
        return;
    }
    if (set) {
        const data = settings();
        if (target.type === 'checkbox') data[set] = target.checked;
        else if (NUMBERS[set]) {
            // An emptied box keeps the old number instead of falling to the minimum.
            if (target.value.trim()) data[set] = clamp(set, target.value);
            target.value = data[set];
        } else if (['target', 'model'].includes(set)) {
            pickLanguage(target.value, value => { data[set] = value; saveSettings(); });
            return;
        } else data[set] = target.value;
        saveSettings();
        if (set === 'footnoteMode') showAll();
        if (REDRAW.has(set)) {
            refreshPanel();
            root.querySelector(`[data-set="${set}"]`)?.focus();
        }
    } else if (text) {
        const scope = textScope === 'common' ? commonScope() : textScope === 'character' ? characterScope(currentCharacter()?.avatar, true) : chatScope(true);
        scope[text] = target.value;
        if (textScope === 'chat') saveChatScope();
        else saveSettings();
    } else if (bot) {
        characterScope(currentCharacter()?.avatar, true).bot[bot] = target.value.trim();
        saveSettings();
        if (bot === 'origin') refreshPanel();
    } else if (picked) {
        chosen = target.value;
        refreshPanel();
    } else if (itemOn) {
        const { cards, words } = scopeForCards(true);
        const found = [...cards, ...words].find(item => item.id === itemOn);
        if (found) found.enabled = target.checked;
        saveCards();
    }
}

async function onClick(event) {
    const target = event.target.closest('button');
    if (!target) return;
    const { tab: page, text, cards, act, id } = target.dataset;
    if (page) tab = page;
    if (text) textScope = text;
    if (cards) cardScope = cards;
    if (page || text || cards) {
        refreshPanel();
        const [name, value] = page ? ['tab', page] : text ? ['text', text] : ['cards', cards];
        root.querySelector(`button[data-${name}="${value}"]`)?.focus();
        return;
    }
    if (act === 'bulk') await runBulk(target.dataset.who);
    if (act?.startsWith('records-') || act === 'reset') await recordAction(act);
    if (act === 'bulk-stop') stopBulk();
    const [kind, verb] = act?.split('-') ?? [];
    if (LISTS[kind] && ['new', 'edit'].includes(verb)) await editItem(kind, id);
    if (LISTS[kind] && verb === 'clear') await clearItems(kind);
    if (act === 'ai-scan') await scanAll();
    if (act === 'ai-me') await askAi('me');
    if (act === 'ai-profile') await askAi('profile');
    if (act === 'ai-cards') await askAi('cards');
    if (act === 'ai-people') await askAi('people');
    if (act === 'ai-words') await askAi('words');
    if (act === 'ai-stop') job?.abort();
    if (act === 'backup-save') saveFile('naratmal', makeBackup());
    if (act === 'backup-open') root.querySelector('[data-backup]').click();
    if (LISTS[kind] && verb === 'delete') {
        const items = scopeForCards(true)[LISTS[kind].key];
        const found = items.find(item => item.id === id);
        if (!found || !await ctx().Popup.show.confirm(kind === 'word' ? '이 낱말을 지울까요?' : '말씨를 지울까요?', escape(LISTS[kind].title(found)), ERASE)) return;
        items.splice(items.indexOf(found), 1);
        await saveCards();
        refreshPanel();
    }
}

export function createPanel() {
    const holder = document.getElementById('extensions_settings2') ?? document.getElementById('extensions_settings');
    if (!holder || root) return;
    root = document.createElement('div');
    root.id = 'naratmal_settings';
    root.className = 'nrt';
    root.innerHTML = '<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b class="nrt-name"><span class="nrt-face-small"></span>나랏말</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content nrt-content"></div></div>';
    holder.append(root);
    watchTheme();
    root.addEventListener('change', onChange);
    root.addEventListener('input', ({ target }) => {
        if (target.dataset.set === 'freedom') target.style.setProperty('--nrt-at', `${(target.value - 1) * 25}%`);
    });
    root.addEventListener('click', onClick);
    // The panel is drawn from live data each time it opens.
    root.querySelector('.inline-drawer-toggle').addEventListener('click', refreshPanel);
    refreshPanel();
    fetch(new URL('../manifest.json', import.meta.url), { cache: 'no-cache' }).then(reply => reply.json()).then(manifest => {
        version = `v${escape(manifest.version)}`;
        root.querySelector('.nrt-version').textContent = version;
    }).catch(() => { /* The panel works without its number. */ });
}

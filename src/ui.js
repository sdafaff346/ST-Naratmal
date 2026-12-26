import { characterScope, chatCharacters, chatScope, commonScope, ctx, saveChatScope, saveSettings, settings } from './store.js';
import { bulkRunning, recordOf, saveEdit, showAll, stopBulk, translateAll, translateMessage, untranslated } from './messages.js';
import { CARD_FIELDS, newCard, sameCard } from './cards.js';
import { analyse } from './analysis.js';
import { profiles } from './request.js';
import { mascot } from './mascot.js';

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
    name: ['이름', '원문에 나오는 이름 그대로', 1],
    koName: ['번역할 때 쓸 이름', '비우면 알아서 옮겨요', 1],
    aliases: ['다른 이름·별명', '쉼표로 나눠 적어요', 1],
    level: ['존댓말·반말', '예: 손님에게는 해요체, 동생에게는 반말', 2],
    endings: ['말끝', '예: -거든, -잖아를 자주 씀', 2],
    habits: ['말버릇', '예: 말을 시작할 때 “아니 근데”', 2],
    address: ['상대를 부르는 말', '예: 단골 → 사장님, 동생 → 야', 2],
    tone: ['말투 분위기', '예: 무뚝뚝하지만 끝에 챙겨 줌', 2],
    examples: ['예시 대사', '이 인물이 할 법한 말을 2~3줄', 3],
};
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
    return button('bulk', waiting ? `남은 답변 ${waiting}개 번역` : '번역할 답변 없음', waiting ? '' : 'disabled').replace('nrt-button', 'nrt-button nrt-main');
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
}

/** Work that ends in the background only redraws its own page, so text being typed on another one stays. */
const redraw = page => tab === page ? refreshPanel() : refreshCount();

function basePage() {
    const data = settings();
    const list = profiles();
    const known = { '': '지금 연결된 모델', ...Object.fromEntries(list.map(item => [item.id, item.name])) };
    if (data.profile && !known[data.profile]) known[data.profile] = '없어진 프로필 (다시 골라 주세요)';
    return `
${choice('profile', '번역할 모델', known, list.length ? '커넥션 프로필에서 골라요. API 키는 나랏말에 저장하지 않아요.' : '커넥션 프로필을 만들면 채팅과 다른 모델로 번역할 수 있어요.')}
${check('autoIn', '답변이 오면 자동으로 번역', '꺼도 메시지의 번역 버튼으로 쓸 수 있어요.')}
${check('autoOut', '내가 쓴 글도 번역해서 보내기', '화면에는 내가 쓴 글이 남고, AI에게는 번역이 가요.')}
<div class="nrt-freedom"><div class="nrt-between" id="nrt-freedom-label"><span>번역 방식</span><b>${FREEDOM[data.freedom][0]}</b></div>
<input type="range" min="1" max="5" step="1" value="${data.freedom}" style="--nrt-at:${(data.freedom - 1) * 25}%" data-set="freedom" aria-labelledby="nrt-freedom-label" aria-valuetext="${FREEDOM[data.freedom][0]}">
<div class="nrt-ends"><span>말뜻 그대로</span><span>의역</span></div>
<small>${FREEDOM[data.freedom][1]} 어느 쪽을 골라도 빠뜨리거나 줄이지 않고 세세하게 옮겨요.</small></div>
${choice('footnotes', '역주', { off: '달지 않기', few: '꼭 필요할 때만', many: '자세히' }, '모르면 이해하기 어려운 말장난이나 문화를 짧게 풀어 줘요.')}
${data.footnotes === 'off' ? '' : choice('footnoteMode', '역주 보는 방법', { tap: '번호를 누르면 보기', below: '문단 바로 아래', end: '글 맨 아래에 접기', off: '숨기기' })}
<div class="nrt-row nrt-bulk">${bulkRow()}</div>`;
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

function cardList(cards) {
    if (!cards.length) return empty(cardScope === 'chat' ? '이 채팅에만 쓸 카드가 없어요. 없으면 캐릭터 카드를 그대로 써요.' : '아직 말투 카드가 없어요. 직접 쓰거나 AI에게 초안을 맡겨 보세요.');
    return `<ul class="nrt-cards">${cards.map(card => `<li>
<button type="button" class="nrt-card" data-act="card-edit" data-id="${escape(card.id)}"><b>${escape(card.koName || card.name)}</b>${card.main ? '<i>주인공</i>' : ''}${card.check ? '<i class="nrt-warn">원작 확인 필요</i>' : ''}<span>${escape(card.level || card.tone || '말투를 적어 주세요')}</span></button>
<button type="button" class="nrt-icon fa-solid fa-trash-can" data-act="card-delete" data-id="${escape(card.id)}" title="지우기" aria-label="${escape(card.name)} 카드 지우기"></button>
<input type="checkbox" class="nrt-switch" data-card-on="${escape(card.id)}"${card.enabled ? ' checked' : ''} aria-label="${escape(card.name)} 카드 사용"></li>`).join('')}</ul>`;
}

function peoplePage() {
    const now = currentCharacter();
    if (!now) return empty('캐릭터 채팅을 열면 봇 종류와 말투 카드를 정할 수 있어요.');
    const { bot } = characterScope(now.avatar);
    const cards = scopeForCards().cards;
    const busy = job ? 'disabled' : '';
    return `${memberPicker()}
<section><h4>봇 종류</h4>
<div class="nrt-pair">${field('창작 구분', `<select class="text_pole" data-bot="origin">${options(ORIGINS, bot.origin)}</select>`, '원작이 있으면 2차')}${field('봇 구성', `<select class="text_pole" data-bot="type">${options(TYPES, bot.type)}</select>`)}</div>
${bot.origin === 'fan' ? field('원작 이름', `<input class="text_pole" data-bot="work" value="${escape(bot.work)}" placeholder="작품 제목">`, '원작의 공식 이름 표기와 말투를 참고해요.') : ''}
<div class="nrt-row">${button('ai-profile', 'AI에게 물어보기', busy)}</div></section>
<section><h4>말투 카드</h4>
${segments('cards', { character: '이 캐릭터', chat: '이 채팅만' }, cardScope)}
${cardList(cards)}
<div class="nrt-row">${button('card-new', '직접 쓰기', busy)}${button('ai-cards', 'AI 초안', busy)}${button('ai-people', '새 인물 찾기', busy)}</div>
<p class="nrt-hint">AI 버튼을 누르면 캐릭터 설명과 최근 대화가 번역 모델로 한 번 전송돼요. 저장을 누르기 전에는 바뀌지 않아요.</p>
<div class="nrt-job" role="status" ${job ? '' : 'hidden'}>${settings().mascot ? mascot('run', settings().motion) : ''}<span>자료를 읽는 중이에요</span>${button('ai-stop', '취소')}</div></section>`;
}

function morePage() {
    return `<div class="nrt-pair">${field('번역 결과 언어', `<input class="text_pole" data-set="target" value="${escape(settings().target)}">`, '원문 언어는 알아서 알아봐요.')}${field('AI에게 보낼 언어', `<input class="text_pole" data-set="model" value="${escape(settings().model)}">`, '내 글 번역에 써요.')}</div>
${check('notes', '속뜻 풀이 남기기', '슬랭과 관용구를 먼저 풀이하고 옮겨요. 비교 화면에서 볼 수 있어요.')}
${check('review', '한 번 더 다듬기', '번역투와 빠진 곳을 다시 살펴요. 시간과 비용이 약 두 배예요.')}
${field('함께 읽을 앞 대화 수', number('contextCount', 0, 10), '많을수록 문맥을 잘 알지만 비용이 늘어요.')}
<div class="nrt-pair">${field('응답 길이 (토큰)', number('maxTokens', 512, 65536), '답이 끊기면 늘려 주세요.')}${field('기다리는 시간 (초)', number('timeout', 20, 900))}</div>
${field('건드리지 않을 태그', `<input class="text_pole" data-set="skipTags" value="${escape(settings().skipTags)}" placeholder="예: status, memo">`, '이 태그 안의 글은 번역하지 않아요. 쉼표로 나눠요.')}
${check('mascot', '망아지 보이기')}${check('motion', '망아지 움직이기')}`;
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

const PAGES = { base: basePage, text: textPage, people: peoplePage, more: morePage };

export function refreshPanel() {
    if (!root) return;
    const data = settings();
    data.freedom = Math.min(5, Math.max(1, Math.round(data.freedom) || 3));
    root.querySelector('.nrt-content').innerHTML = `
<div class="nrt-top">${data.mascot ? mascot(data.enabled ? 'calm' : 'idle', data.motion) : ''}${check('enabled', '<b>나랏말</b>', headline())}</div>
${warning()}
${segments('tab', { base: '번역', text: '지시문', people: '인물', more: '더보기' }, tab)}
<div class="nrt-page">${PAGES[tab]()}</div>`;
}

function scopeForCards(create = false) {
    return cardScope === 'chat' ? chatScope(create) : characterScope(currentCharacter()?.avatar, create);
}

const saveCards = () => cardScope === 'chat' ? saveChatScope() : saveSettings();

function popup(content, ok, options = {}) {
    const { Popup, POPUP_TYPE } = ctx();
    return new Popup(content, POPUP_TYPE.CONFIRM, '', { okButton: ok, cancelButton: '취소', wide: true, allowVerticalScrolling: true, ...options });
}

function cardForm(card) {
    return `${CARD_FIELDS.map(key => {
        const [label, hint, rows] = FIELD_UI[key];
        return field(label, rows === 1
            ? `<input class="text_pole" data-field="${key}" value="${escape(card[key])}" placeholder="${escape(hint)}">`
            : `<textarea class="text_pole" rows="${rows}" data-field="${key}" placeholder="${escape(hint)}">${escape(card[key])}</textarea>`);
    }).join('')}<label class="nrt-check"><span>주인공<small>이름이 안 나와도 말투를 항상 참고해요.</small></span><input type="checkbox" class="nrt-switch" data-field="main"${card.main ? ' checked' : ''}></label>`;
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

async function editCard(id) {
    const scope = scopeForCards(true);
    const { cards } = scope;
    const old = cards.find(card => card.id === id);
    const element = dialog(`<h3>${old ? '말투 카드 고치기' : '새 말투 카드'}</h3>${cardForm(old ?? newCard())}`);
    const where = cardScope;
    if (!await popup(element, '저장').show()) return;
    const values = readForm(element);
    if (!values.name && !values.koName) {
        toastr.warning('이름이 비어 있어서 저장하지 않았어요.', '나랏말');
        return;
    }
    if (old) Object.assign(old, values, { source: 'manual', check: false });
    else cards.push(newCard(values));
    if (where === 'chat') await saveChatScope();
    else saveSettings();
    refreshPanel();
}

/** Drafts are only stored after the user has looked at them. Existing people start unticked. */
async function reviewDraft(result, scope, commit) {
    const element = dialog(`<h3>AI가 쓴 초안</h3><p class="nrt-hint">쓸 카드만 골라 주세요. 이름을 누르면 고칠 수 있어요.</p>
${result.cards.map((card, index) => {
        const exists = scope.cards.some(old => sameCard(old, card));
        return `<details class="nrt-draft" data-index="${index}"${result.cards.length === 1 ? ' open' : ''}><summary><input type="checkbox" class="nrt-use"${exists ? '' : ' checked'} aria-label="${escape(card.name)} 카드 저장"> <b>${escape(card.koName || card.name)}</b>${exists ? '<i class="nrt-warn">체크하면 있던 카드를 바꿔요</i>' : ''}${card.check ? '<i class="nrt-warn">원작 확인 필요</i>' : ''}</summary>${cardForm(card)}</details>`;
    }).join('')}`);
    if (!await popup(element, '고른 카드 저장').show()) return;
    let saved = 0;
    for (const item of element.querySelectorAll('.nrt-draft')) {
        if (!item.querySelector('.nrt-use').checked) continue;
        const draft = result.cards[Number(item.dataset.index)];
        const card = newCard({ ...draft, ...readForm(item), source: 'ai' });
        const at = scope.cards.findIndex(old => sameCard(old, card));
        if (at >= 0) scope.cards[at] = card;
        else scope.cards.push(card);
        saved++;
    }
    await commit();
    if (saved) toastr.success(`말투 카드 ${saved}개를 저장했어요.`, '나랏말');
}

async function askAi(mode) {
    const character = currentCharacter();
    if (!character || job) return;
    const chat = ctx().getCurrentChatId();
    const where = cardScope;
    const scope = scopeForCards(true);
    const known = [...characterScope(character.avatar).cards, ...chatScope().cards];
    const mine = job = new AbortController();
    refreshPanel();
    try {
        const result = await analyse(character.avatar, mode, known, settings().target, mine.signal);
        job = null;
        redraw('people');
        if (mode === 'profile') {
            const words = `${ORIGINS[result.origin]} · ${TYPES[result.type]}${result.work ? `\n원작: ${result.work}` : ''}\n\n${result.reason}`;
            const element = dialog(`<h3>AI는 이렇게 봤어요</h3><p class="nrt-pre">${escape(words)}</p>`);
            if (!await popup(element, '이대로 쓰기', { wide: false }).show()) return;
            Object.assign(characterScope(character.avatar, true).bot, { origin: result.origin, type: result.type, work: result.work });
            saveSettings();
        } else {
            const cards = mode === 'people' ? result.cards.filter(card => !known.some(old => sameCard(old, card))) : result.cards;
            if (!cards.length) {
                toastr.info(mode === 'people' ? '새로 나온 인물이 없어요.' : 'AI가 인물을 찾지 못했어요.', '나랏말');
                return;
            }
            await reviewDraft({ ...result, cards }, scope, async () => {
                if (where !== 'chat') saveSettings();
                else if (ctx().getCurrentChatId() === chat) await saveChatScope();
                else throw new Error('그 사이 다른 채팅으로 옮겨서 저장하지 못했어요.');
            });
        }
    } catch (error) {
        if (error.name !== 'AbortError') toastr.error(error.message, '나랏말', { escapeHtml: true });
    } finally {
        if (job === mine) job = null;
        redraw('people');
    }
}

export async function runBulk() {
    if (!settings().enabled) {
        toastr.info('나랏말이 꺼져 있어요.', '나랏말');
        return;
    }
    if (bulkRunning()) return;
    const running = translateAll(({ done, failed, all }) => {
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
${list('역주', record.footnotes?.map((note, index) => `${index + 1}. ${escape(note)}`))}
${outgoing ? '' : `<div class="nrt-row nrt-retry"><select class="text_pole" aria-label="번역 방식">${options(Object.fromEntries(Object.entries(FREEDOM).map(([key, [label]]) => [key, label])), String(record.freedom ?? settings().freedom))}</select><button type="button" class="nrt-button">이 방식으로 다시 번역</button></div>`}`);
    const box = popup(element, outgoing ? '닫기' : '저장', { large: true });
    element.querySelector('.nrt-retry button')?.addEventListener('click', async () => {
        const freedom = Number(element.querySelector('.nrt-retry select').value);
        await box.completeCancelled();
        translateMessage(message, { force: true, freedom });
    });
    const saved = await box.show();
    const text = element.querySelector('.nrt-edit').value;
    if (saved && !outgoing && text !== record.text) {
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

const NUMBERS = { freedom: [1, 5], contextCount: [0, 10], maxTokens: [512, 65536], timeout: [20, 900] };
const REDRAW = new Set(['enabled', 'freedom', 'footnotes', 'mascot', 'motion', 'profile', 'target']);

function onChange({ target }) {
    const { set, text, bot, pick: picked, cardOn } = target.dataset;
    if (set) {
        const data = settings();
        if (target.type === 'checkbox') data[set] = target.checked;
        else if (NUMBERS[set]) {
            const [min, max] = NUMBERS[set];
            // An emptied box keeps the old number instead of falling to the minimum.
            if (target.value.trim()) data[set] = Math.min(max, Math.max(min, Math.round(Number(target.value)) || min));
            target.value = data[set];
        } else data[set] = ['target', 'model'].includes(set) ? target.value.trim() || (set === 'target' ? 'Korean' : 'English') : target.value;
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
    } else if (cardOn) {
        const card = scopeForCards(true).cards.find(item => item.id === cardOn);
        if (card) card.enabled = target.checked;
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
    if (act === 'bulk') await runBulk();
    if (act === 'bulk-stop') stopBulk();
    if (act === 'card-new') await editCard();
    if (act === 'card-edit') await editCard(id);
    if (act === 'ai-profile') await askAi('profile');
    if (act === 'ai-cards') await askAi('cards');
    if (act === 'ai-people') await askAi('people');
    if (act === 'ai-stop') job?.abort();
    if (act === 'card-delete') {
        const list = scopeForCards(true).cards;
        const card = list.find(item => item.id === id);
        if (!card || !await ctx().Popup.show.confirm('말투 카드를 지울까요?', escape(card.koName || card.name))) return;
        list.splice(list.indexOf(card), 1);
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
    root.innerHTML = '<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>나랏말</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content nrt-content"></div></div>';
    holder.append(root);
    root.addEventListener('change', onChange);
    root.addEventListener('input', ({ target }) => {
        if (target.dataset.set === 'freedom') target.style.setProperty('--nrt-at', `${(target.value - 1) * 25}%`);
    });
    root.addEventListener('click', onClick);
    // The panel is drawn from live data each time it opens.
    root.querySelector('.inline-drawer-toggle').addEventListener('click', refreshPanel);
    refreshPanel();
}

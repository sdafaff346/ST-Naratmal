// The three notebooks (all chats, this character, this chat) and everything written in them.

import { characterScope, chatCharacters, chatScope, commonScope, ctx, languages, saveChatScope, saveSettings } from './store.js';
import { CARD_FIELDS, cardNames, fillNames, newCard, sameCard, useCharMacro, withNames } from './cards.js';
import { newWord, parseLines, placeOf, sameWord, spellings } from './words.js';
import { analyseUser, lookUp, scan, scanMaterial, writeInstruction } from './analysis.js';
import { LANGUAGES, languageLabel } from './language.js';
import { roughTokens } from './request.js';
import { bare, ownTurns } from './messages.js';
import { ERASE, button, checked, dialog, escape, field, options, popup, readForm } from './parts.js';

export const BOOKS = { common: '모든 채팅', character: '이 캐릭터', chat: '이 채팅' };
export const ORIGINS = { '': '정하지 않음', original: '1차 창작', fan: '2차 창작' };
export const TYPES = { '': '정하지 않음', single: '1인봇', multi: '다인봇', sim: '시뮬레이션봇', rpg: 'RPG봇' };
export const SWEAR = { '': '원문만큼', none: '욕 없이', mild: '순하게', strong: '세게', max: '아주 세게' };
export const WORD_KINDS = { '': '정하지 않음', place: '지명', group: '조직', skill: '기술', item: '물건', slang: '속어·관용 표현' };
export const OWN_NEEDED = 4;
const FIELD_UI = {
    name: ['이름', '1인봇은 {{char}}, 아니면 원문 이름', 1],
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

/** Set by the panel: what to draw again when a notebook changes. */
export const desk = { redraw: () => {}, progress: () => {}, unfold: () => {}, job: null, member: '' };

export function currentCharacter() {
    const members = chatCharacters();
    return members.find(item => item.avatar === desk.member) ?? members[0];
}

export const canOpen = book => book === 'common' || Boolean(book === 'character' ? currentCharacter() : ctx().getCurrentChatId());

export function openBook(book, create = false) {
    if (book === 'common') return commonScope();
    return book === 'chat' ? chatScope(create) : characterScope(currentCharacter()?.avatar, create);
}

export const saveBook = book => book === 'chat' ? saveChatScope() : saveSettings();

const choices = () => Object.fromEntries(Object.entries(BOOKS).filter(([book]) => canOpen(book)));

/**
 * The notebook that was chosen when the work began, however long that takes. It is looked up anew each time, because
 * SillyTavern replaces the data of a chat whenever it reads the file again.
 */
function keeper(book) {
    const chat = ctx().getCurrentChatId();
    const avatar = currentCharacter()?.avatar;
    const scope = () => {
        if (book === 'chat' && ctx().getCurrentChatId() !== chat) throw new Error('그 사이 다른 채팅으로 옮겨서 저장하지 못했어요.');
        return book === 'character' ? characterScope(avatar, true) : openBook(book, true);
    };
    return { scope, save: async () => { scope(); await saveBook(book); } };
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

export function wordForm(word) {
    return `${field('원문 낱말', `<input class="text_pole" data-field="source" value="${escape(word.source)}" placeholder="예: Night Oven">`, '다르게도 쓰면 쉼표로 나눠 적어요.')}${field('번역할 말', `<input class="text_pole" data-field="target" value="${escape(word.target)}" placeholder="예: 밤의 화덕">`)}${field('종류', `<select class="text_pole" data-field="kind">${options(WORD_KINDS, word.kind)}</select>`, '속어·관용 표현은 문장에 맞게 바꿔 써요. 번역을 여러 개 적으면 어울리는 것을 골라요. 나머지는 적은 말 그대로 써요.')}${field('뜻이나 설명', `<textarea class="text_pole" rows="2" data-field="note" placeholder="예: 밤에만 여는 빵집">${escape(word.note)}</textarea>`, '번역 모델만 읽고, 번역문에는 나오지 않아요.')}`;
}

/** The sentences around a word: in this text, else in the newest message that has it. */
function exampleOf(word, first = '') {
    for (const text of [first, ...[...ctx().chat ?? []].reverse().filter(item => !item.is_system).map(item => item.mes ?? '')]) {
        const at = placeOf(text, word);
        if (at >= 0) return bare(text.slice(Math.max(0, at - 300), at + word.length + 300)).trim();
    }
    return '';
}

/** Adds a button to a word form that asks the AI what the word means and offers renderings. Returns what stops it. */
function addMeaning(element, first) {
    const input = name => element.querySelector(`[data-field="${name}"]`);
    const part = document.createElement('div');
    part.className = 'nrt-meaning';
    part.innerHTML = `${button('mean', 'AI에게 뜻 물어보기')}<div aria-live="polite"></div>`;
    input('source').closest('.nrt-field').after(part);
    const [ask, box] = part.children;
    let running = null;
    let found = null;
    let filled = '';
    ask.addEventListener('click', async () => {
        if (running) return running.abort();
        const [word] = spellings(input('source').value);
        if (!word) return void toastr.info('원문 낱말을 먼저 고르거나 적어 주세요.', '나랏말');
        const mine = running = new AbortController();
        ask.textContent = '묻는 중이에요. 취소';
        try {
            found = { word, ...await lookUp(word, exampleOf(word, first), languages().target, mine.signal) };
            box.innerHTML = `<p><b>${escape(word)}</b>${escape([found.meaning, found.tone].filter(Boolean).join(' '))}</p><p class="nrt-hint">마음에 드는 말을 누르면 아래에 채워져요. 여러 개 골라도 돼요.</p>
<div class="nrt-offers">${found.options.map((item, index) => `<button type="button" data-offer="${index}"><b>${escape(item.target)}</b>${item.feel ? `<small>${escape(item.feel)}</small>` : ''}</button>`).join('')}</div>`;
        } catch (error) {
            if (error.name !== 'AbortError') toastr.error(error.message, '뜻을 묻지 못했어요', { escapeHtml: true });
        } finally {
            running = null;
            ask.textContent = 'AI에게 뜻 물어보기';
        }
    });
    box.addEventListener('click', ({ target }) => {
        const offer = target.closest('[data-offer]');
        if (!offer) return;
        offer.setAttribute('aria-pressed', String(offer.getAttribute('aria-pressed') !== 'true'));
        input('target').value = [...box.querySelectorAll('[aria-pressed="true"]')].map(item => found.options[item.dataset.offer].target).join(', ');
        if (found.kind) input('kind').value = found.kind;
        // Another word may have been picked since; its other forms do not belong there.
        const now = spellings(input('source').value);
        if (now[0] === found.word) input('source').value = [...now, ...found.forms.filter(form => !now.some(old => old.toLowerCase() === form.toLowerCase()))].join(', ');
        const note = [found.meaning, found.tone].filter(Boolean).join(' ');
        // What the user wrote there themselves stays.
        if (!input('note').value.trim() || input('note').value === filled) input('note').value = filled = note;
    });
    return () => running?.abort();
}

export const bookField = (book, label = '적을 서책') => field(label, `<select class="text_pole" data-book>${options(choices(), book)}</select>`);

const named = card => withNames(card, currentCharacter()?.name, ctx().name1);
const isSingle = () => ctx().groupId ? false : characterScope(currentCharacter()?.avatar).bot.type === 'single';

/** Words and voice notes share their editor and draft window. */
export const LISTS = {
    card: {
        key: 'cards', noun: '말씨', form: cardForm, make: newCard, same: (a, b) => sameCard(named(a), named(b)), title: card => card.koName || card.name,
        missing: card => card.name || card.koName ? '' : '이름을 적어 주세요.', edited: { source: 'manual', check: false },
    },
    word: {
        key: 'words', noun: '낱말', form: wordForm, make: newWord, same: sameWord, title: word => `${word.source} → ${word.target}`,
        missing: word => word.source && word.target ? '' : '원문 낱말과 번역할 말을 모두 적어 주세요.', edited: {},
    },
};

/** Puts an entry in a notebook; one for the same word or person makes room and is returned. */
function place(kind, items, entry) {
    const at = items.findIndex(old => LISTS[kind].same(old, entry));
    if (at < 0) return void items.push(entry);
    const [old] = items.splice(at, 1, entry);
    return old;
}

export async function editItem(kind, book, id) {
    const list = LISTS[kind];
    const items = openBook(book, true)[list.key];
    const old = items.find(item => item.id === id);
    const fresh = kind === 'card' && book !== 'common' && isSingle() && !items.some(item => item.name === '{{char}}') ? { name: '{{char}}' } : {};
    const element = dialog(`<h3>${old ? `${list.noun} 고치기` : `새 ${list.noun}`}</h3>${list.form(old ?? list.make(fresh))}${bookField(book)}`);
    const target = () => element.querySelector('[data-book]').value;
    const missing = () => {
        const values = readForm(element);
        return list.missing(values) || (openBook(target())[list.key].some(item => item !== old && list.same(item, values)) ? `그 서책에 이미 있는 ${list.noun}예요.`.replace('낱말예요', '낱말이에요') : '');
    };
    const { save } = keeper(book);
    const stop = kind === 'word' ? addMeaning(element) : () => {};
    const ok = await popup(element, '저장', checked(missing)).show();
    stop();
    if (!ok) return;
    const goal = target();
    const entry = old ? Object.assign(old, readForm(element), list.edited) : list.make(readForm(element));
    if (goal !== book || !old) {
        if (old) items.splice(items.indexOf(old), 1);
        openBook(goal, true)[list.key].push(entry);
    }
    await save();
    if (goal !== book) await saveBook(goal);
    desk.redraw();
}

/** Many words at once, from a list the user already has. */
export async function pasteWords(book) {
    const element = dialog(`<h3>낱말 여러 개 붙여넣기</h3><p class="nrt-hint">한 줄에 하나씩 ‘원문 = 번역’으로 적어요. 설명은 뒤에 | 를 넣고 적어요. 이미 있는 낱말은 그대로 두고 새것만 넣어요.</p>
${field('낱말 목록', '<textarea class="text_pole" rows="9" data-lines placeholder="Night Oven = 밤의 화덕 | 밤에만 여는 빵집&#10;slay = 찢었다, 미쳤다 | 멋지게 해냈다는 칭찬"></textarea>')}
${field('종류', `<select class="text_pole" data-kind>${options(WORD_KINDS, '')}</select>`, '여기 적은 낱말 모두에 써요. 속어·관용 표현은 문장에 맞게 조금씩 바꿔 써요.')}${bookField(book)}`);
    const read = () => parseLines(element.querySelector('[data-lines]').value, element.querySelector('[data-kind]').value);
    if (!await popup(element, '넣기', checked(() => read().words.length ? '' : '‘원문 = 번역’ 모양으로 적은 줄이 없어요.')).show()) return;
    const goal = element.querySelector('[data-book]').value;
    const { words, bad } = read();
    const items = openBook(goal, true).words;
    const before = items.length;
    for (const word of words) if (!items.some(old => sameWord(old, word))) items.push(word);
    await saveBook(goal);
    desk.redraw();
    const added = items.length - before;
    toastr.success([`낱말 ${added}개를 넣었어요.`, words.length > added && `${words.length - added}개는 이미 있어서 그대로 뒀어요.`, bad && `${bad}줄은 알아보지 못했어요.`].filter(Boolean).join(' '), '나랏말', { timeOut: 8000 });
}

export async function removeItem(kind, book, id) {
    const items = openBook(book, true)[LISTS[kind].key];
    const found = items.find(item => item.id === id);
    if (!found || !await ctx().Popup.show.confirm(kind === 'word' ? '이 낱말을 지울까요?' : '이 말씨를 지울까요?', escape(LISTS[kind].title(found)), ERASE)) return;
    items.splice(items.indexOf(found), 1);
    await saveBook(book);
    desk.redraw();
}

export async function clearItems(kind, book) {
    const items = openBook(book, true)[LISTS[kind].key];
    if (!await ctx().Popup.show.confirm(kind === 'word' ? '낱말을 모두 비울까요?' : '말씨를 모두 비울까요?', `‘${BOOKS[book]}’ 서책에 적은 ${items.length}개를 지워요. 되돌릴 수 없으니 필요하면 먼저 백업하세요.`, ERASE)) return;
    items.length = 0;
    await saveBook(book);
    desk.redraw();
}

/**
 * Drafts are only stored after the user has looked at them. Existing entries start unticked.
 * @param {{kind: 'card'|'word', drafts: object[], items: () => object[]}[]} groups
 */
async function reviewDraft(groups, commit, note = '', bot = null) {
    const only = groups.length === 1 && !bot ? groups[0] : null;
    const element = dialog(`<h3>AI가 쓴 초안</h3>${note ? `<p class="nrt-hint">${escape(note)}</p>` : ''}<p class="nrt-hint">쓸 ${only ? LISTS[only.kind].noun : '것'}만 골라 주세요. 이름을 누르면 고칠 수 있어요.</p>
${bot ? `<label class="nrt-tick"><input type="checkbox" data-bot-use checked><span>봇 종류: ${escape(bot.label)}</span></label>` : ''}
${groups.map(({ kind, drafts, items }, at) => `<section data-group="${at}">${only ? '' : `<h4>${LISTS[kind].noun} ${drafts.length}개</h4>`}${drafts.map((draft, index) => {
        const list = LISTS[kind];
        const exists = items().some(old => list.same(old, draft));
        return `<details class="nrt-draft" data-index="${index}"${only && drafts.length === 1 ? ' open' : ''}><summary><input type="checkbox" class="nrt-use"${exists ? '' : ' checked'} aria-label="${escape(list.title(draft))} 저장"> <b>${escape(list.title(draft))}</b>${exists ? '<i class="nrt-warn">체크하면 있던 것을 바꿔요</i>' : ''}${draft.check ? '<i class="nrt-warn">원작 확인 필요</i>' : ''}</summary>${list.form(draft)}</details>`;
    }).join('')}</section>`).join('')}`);
    const chosen = () => [...element.querySelectorAll('.nrt-draft')].filter(item => item.querySelector('.nrt-use').checked)
        .map(item => ({ ...groups[item.closest('[data-group]').dataset.group], item }));
    const missing = () => chosen().map(({ kind, item }) => LISTS[kind].missing(readForm(item))).find(Boolean) ?? '';
    if (!await popup(element, only ? `고른 ${LISTS[only.kind].noun} 저장` : '고른 것 저장', checked(missing)).show()) return;
    const count = {};
    const useBot = Boolean(element.querySelector('[data-bot-use]')?.checked);
    if (useBot) bot.save();
    for (const { kind, drafts, items, item } of chosen()) {
        const list = LISTS[kind];
        const entry = list.make({ ...drafts[Number(item.dataset.index)], ...readForm(item) });
        const old = items().find(one => list.same(one, entry));
        // The AI does not decide this one, so a new draft keeps what the user chose before.
        if (old && kind === 'card') for (const key of ['swear', 'swearStyle']) entry[key] ||= old[key] ?? '';
        place(kind, items(), entry);
        count[list.noun] = (count[list.noun] ?? 0) + 1;
    }
    await commit();
    const words = [useBot && '봇 종류', ...Object.entries(count).map(([noun, value]) => `${noun} ${value}개`)].filter(Boolean).join(', ');
    if (words) toastr.success(`${words}를 저장했어요.`, '나랏말');
}

/** Runs one reading job with a cancel button on the page; the drafts are looked at after it. */
async function read(title, work) {
    const mine = desk.job = new AbortController();
    desk.redraw();
    const finish = () => {
        if (desk.job === mine) desk.job = null;
        desk.redraw();
    };
    try {
        await work(mine, finish);
    } catch (error) {
        if (error.name !== 'AbortError') toastr.error(error.message, title, { escapeHtml: true });
    } finally {
        finish();
    }
}

/** The user's own voice note, from what they wrote in this chat. */
export async function draftOwn(book) {
    if (desk.job) return;
    const { scope, save } = keeper(book);
    await read('나랏말', async (mine, finish) => {
        const drafts = await analyseUser(ownTurns(), languages().target, mine.signal);
        finish();
        if (drafts.length) await reviewDraft([{ kind: 'card', drafts, items: () => scope().cards }], save);
        else toastr.info('내 글에서 말씨를 찾지 못했어요.', '나랏말');
    });
}

const RANGES = [[30, '최근 메시지 30개'], [100, '최근 메시지 100개'], [0, '이 채팅 전체']];

/** Reads the card, the lorebook and the chat, and drafts voice notes and words together. */
export async function scanAll(book) {
    const character = currentCharacter();
    if (!character || desk.job) return;
    const chat = ctx().getCurrentChatId();
    const element = dialog(`<h3>낱말과 말씨 채우기</h3>
<p class="nrt-hint">${escape(character.name)}의 설명, 로어북, 대화를 읽고 이 이야기만의 낱말과 인물의 말씨를 찾아요. 이미 적은 것은 빼고 새것만 찾아요.</p>
<label class="nrt-tick"><input type="checkbox" data-want="words" checked><span>낱말<small>지명, 조직, 기술처럼 늘 같은 말로 옮길 이름</small></span></label>
<label class="nrt-tick"><input type="checkbox" data-want="slang" checked><span>속어·관용 표현<small>대화에 나온 유행어, 욕, 사투리, 관용구</small></span></label>
<label class="nrt-tick"><input type="checkbox" data-want="cards" checked><span>말씨</span></label>
${field('읽을 대화', `<select class="text_pole" data-range>${RANGES.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select>`)}
${bookField(book)}
<p class="nrt-hint" data-cost aria-live="polite">양을 재는 중이에요.</p>`);
    const range = element.querySelector('[data-range]');
    const wants = () => ({ cards: element.querySelector('[data-want="cards"]').checked, words: element.querySelector('[data-want="words"]').checked, slang: element.querySelector('[data-want="slang"]').checked });
    const measure = async () => {
        const count = range.value;
        const label = element.querySelector('[data-cost]');
        try {
            const { parts, left } = await scanMaterial(character.avatar, Number(count));
            if (range.value === count) label.textContent = `스캔 모델에 ${parts.length > 1 ? `${parts.length}번에 나눠` : '한 번'} 보내요.${left ? ` 너무 길어서 오래된 메시지 ${left}개는 읽지 않아요.` : ''} 저장을 누르기 전에는 아무것도 바뀌지 않아요.`;
        } catch (error) {
            label.textContent = error.message;
        }
    };
    range.addEventListener('change', measure);
    measure();
    if (!await popup(element, '스캔 시작', { wide: false, ...checked(() => Object.values(wants()).some(Boolean) ? '' : '찾을 것을 하나는 골라 주세요.') }).show()) return;
    if (ctx().getCurrentChatId() !== chat || desk.job) return;
    const want = wants();
    const goal = element.querySelector('[data-book]').value;
    const own = characterScope(character.avatar, true);
    const { scope, save } = keeper(goal);
    const all = key => [...commonScope()[key], ...(goal === 'chat' && chatScope().fresh[key] ? [] : own[key]), ...chatScope()[key]];
    const known = all('cards').map(card => withNames(card, character.name, ctx().name1));
    await read('스캔 실패', async (mine, finish) => {
        const { parts } = await scanMaterial(character.avatar, Number(range.value));
        const found = await scan({ parts, cards: known, words: all('words'), want, target: languages().target }, mine.signal, (index, total) => {
            mine.note = `읽는 중이에요 (${index + 1}/${total})`;
            desk.progress(mine.note);
        });
        finish();
        const hero = card => cardNames(card).some(name => name.toLowerCase() === character.name.toLowerCase());
        const single = goal !== 'common' && !ctx().groupId && (own.bot.type || found.type) === 'single';
        const cards = single && !known.some(hero) && found.cards.some(card => card.main || hero(card)) ? useCharMacro(found.cards, character.name) : found.cards;
        const groups = [{ kind: 'word', drafts: found.words, items: () => scope().words }, { kind: 'card', drafts: cards, items: () => scope().cards }].filter(group => group.drafts.length);
        const unset = !own.bot.origin && !own.bot.type && (found.origin || found.type);
        const bot = unset ? {
            label: `${[found.origin && ORIGINS[found.origin], found.type && TYPES[found.type]].filter(Boolean).join(', ')}${found.work ? ` (${found.work})` : ''}`,
            save: () => { Object.assign(own.bot, { origin: found.origin, type: found.type, work: found.work }); saveSettings(); },
        } : null;
        if (groups.length || bot) await reviewDraft(groups, save, found.failed ? `중간에 멈춰서 앞부분에서 찾은 것만 보여요. ${found.failed}` : '', bot);
        else toastr.info('새로 찾은 것이 없어요.', '나랏말');
    });
}

/** Lets the AI write the translation instruction of this character or this chat. Nothing is stored before the user has read it. */
export async function draftInstruction(book) {
    const character = currentCharacter();
    if (!character || desk.job || book === 'common') return;
    const chat = ctx().getCurrentChatId();
    const { target } = languages();
    const written = openBook(book).instruction.trim();
    const setup = dialog(`<h3>AI로 번역 지시문 쓰기</h3>
<p class="nrt-hint">${escape(character.name)}의 설명, 로어북, 대화를 읽고, ${book === 'chat' ? '이 채팅에서만 달라진 관계와 부르는 말, 상황을' : '말투, 상황에 따라 달라지는 말투, 부르는 말, 서술 느낌을'} 번역 지시문으로 정리해요.</p>
${field('원문 언어', `<select class="text_pole" data-from>${options({ '': '알아서 찾기', ...LANGUAGES }, '')}</select>`, `AI 답변이 쓰인 언어예요. ${escape(languageLabel(target))}로 옮길 때 지킬 것을 써요.`)}
${chat ? field('읽을 대화', `<select class="text_pole" data-range>${RANGES.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select>`) : ''}
${written ? `<p class="nrt-hint">이미 적은 지시문이 있어요. 어떻게 할까요?</p><div class="nrt-styles" role="radiogroup" aria-label="이미 적은 지시문"><label><input type="radio" name="nrt-way" value="new" checked><span>살려서 새로 쓰기</span></label><label><input type="radio" name="nrt-way" value="add"><span>두고 덧붙이기</span></label></div>` : ''}
${field('바라는 점 (비워도 돼요)', '<textarea class="text_pole" rows="3" data-wish placeholder="예: 손님에게는 해요체, 동생에게는 편한 반말로 해 줘."></textarea>')}
<p class="nrt-hint">AI를 한 번 불러요. 다 쓰면 먼저 보여 주고, 저장을 눌러야 적혀요.</p>`);
    if (!await popup(setup, '쓰기 시작', { wide: false }).show()) return;
    if (ctx().getCurrentChatId() !== chat || desk.job) return;
    const own = characterScope(character.avatar, true);
    const { scope, save } = keeper(book);
    const append = Boolean(setup.querySelector('[value="add"]')?.checked);
    const here = book === 'chat' ? chatScope() : null;
    // Only what really goes to the translator: nothing switched off, nothing this chat sets aside.
    const known = key => [...commonScope()[key], ...(here?.fresh[key] ? [] : own[key]), ...(here?.[key] ?? [])].filter(item => item.enabled);
    // In a group {{char}} is whoever speaks, so a note for the whole chat needs names.
    const macro = book === 'character' || !ctx().groupId;
    await read('지시문 쓰기 실패', async (mine, finish) => {
        mine.note = '지시문을 쓰는 중이에요';
        desk.progress(mine.note);
        const text = await writeInstruction({
            avatar: character.avatar,
            count: Number(setup.querySelector('[data-range]')?.value ?? 0),
            cards: known('cards').map(card => withNames(card, character.name, ctx().name1)),
            words: known('words'),
            current: written,
            append,
            wider: macro ? own.instruction.trim() : fillNames(own.instruction.trim(), character.name, '{{user}}'),
            wish: setup.querySelector('[data-wish]').value.trim(),
            source: setup.querySelector('[data-from]').value,
            target,
            chat: book === 'chat',
            macro,
        }, mine.signal);
        finish();
        await reviewInstruction(text, append, scope, save, book);
    });
}

async function reviewInstruction(text, append, scope, save, book) {
    const old = scope().instruction.trim();
    const element = dialog(`<h3>AI가 쓴 번역 지시문</h3><p class="nrt-hint">읽어 보고 마음대로 고친 뒤 저장해 주세요. ‘${BOOKS[book]}’ 서책에 적혀요.${!old ? '' : append ? ' 이미 적은 지시문은 그대로 두고 그 아래에 붙여요.' : ' 저장하면 이미 적은 지시문과 바뀌어요.'}</p>
${field('답변 번역 지시문', `<textarea class="text_pole" rows="16" data-draft>${escape(text)}</textarea>`)}<p class="nrt-hint" aria-live="polite" data-size></p>`);
    const draft = element.querySelector('[data-draft]');
    const whole = () => append && scope().instruction.trim() ? `${scope().instruction.trim()}\n\n${draft.value.trim()}` : draft.value.trim();
    const measure = () => { element.querySelector('[data-size]').textContent = `번역할 때마다 약 ${roughTokens(whole()).toLocaleString()}토큰을 더 보내요. 줄이고 싶으면 필요 없는 줄을 지워 주세요.`; };
    element.addEventListener('input', measure);
    measure();
    if (!await popup(element, '저장', checked(() => draft.value.trim() ? '' : '지시문이 비어 있어요.')).show()) return;
    // The box on the page may have been typed in while the AI was writing.
    const before = scope().instruction;
    const written = whole();
    scope().instruction = written;
    await save();
    desk.unfold('texts');
    desk.redraw();
    toastr.success(before.trim() ? '번역 지시문을 저장했어요. 여기를 누르면 전 지시문으로 되돌려요.' : '번역 지시문을 저장했어요. 다음 번역부터 써요.', '나랏말', before.trim() ? { timeOut: 12000, onclick: async () => {
        try {
            if (scope().instruction !== written) return;
            scope().instruction = before;
            await save();
            desk.redraw();
        } catch (error) {
            toastr.warning(error.message, '나랏말', { escapeHtml: true });
        }
    } } : {});
}

/** @returns {Promise<{entry: object, old?: object}|null>} old: the entry that made room */
export async function addWord(element, start, example) {
    const missing = () => LISTS.word.missing(readForm(element));
    const stop = addMeaning(element, example);
    const ok = await popup(element, '사전에 넣기', { wide: false, ...checked(missing) }).show();
    stop();
    if (!ok) return null;
    const book = element.querySelector('[data-book]').value;
    const entry = newWord({ ...start, ...readForm(element) });
    const old = place('word', openBook(book, true).words, entry);
    await saveBook(book);
    desk.redraw();
    return { entry, old };
}

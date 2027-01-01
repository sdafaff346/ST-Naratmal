// Keeping and clearing: translation records, what other translators left, backups and the reset.

import { KEY, ctx, saveChatScope, saveSettings, settings } from './store.js';
import { adoptForeign, applyRecords, clearForeign, clearPast, countForeign, countPast, countRecords, makeRecords, matchRecords, readRecords, wipeRecords } from './records.js';
import { recordOf, removeTranslations, restoreTranslations, translated } from './messages.js';
import { addMissing, applyBackup, countBackup, makeBackup, makeShare, readBackup, readShare } from './backup.js';
import { BOOKS, openBook, saveBook } from './notebook.js';
import { stripMarkers } from './footnotes.js';
import { ERASE, button, dialog, field, options, pickMessages, popup, saveFile } from './parts.js';

const OWN_BACK = '내 글은 내가 쓴 말로 돌아가고, 그때부터 AI도 그 글을 읽어요.';

function recordsPart() {
    if (!ctx().getCurrentChatId()) return '';
    const mine = countRecords();
    const other = countForeign();
    const total = mine.char + mine.user;
    const past = countPast();
    const left = other.char + other.user;
    return `<section class="nrt-group"><h4>이 채팅의 번역 ${total}개</h4>
<p class="nrt-hint">파일로 받아 다른 기기나 복사한 채팅에 넣을 수 있어요. 원문이 똑같은 메시지를 찾아 넣어서 순서가 달라도 돼요.</p>
<div class="nrt-row">${button('records-save', '기록 파일 받기', total ? '' : 'disabled')}${button('records-open', '기록 불러오기')}<input type="file" accept=".json,application/json" data-records hidden></div>
<div class="nrt-row">${button('records-pick', '골라서 지우기', total ? '' : 'disabled')}${button('records-wipe', '모두 지우기', total ? '' : 'disabled')}</div>
${past ? `<div class="nrt-row">${button('records-past', `이전 번역 ${past}개만 비우기`)}</div>` : ''}</section>
${left ? `<section class="nrt-group"><h4>다른 확장이 남긴 번역 ${left}개</h4>
<p class="nrt-hint">가져오면 나랏말에서 고칠 수 있고, 지우면 원문이 보여요.</p>
<div class="nrt-row">${button('records-adopt', '나랏말로 가져오기')}${button('records-clear', '지우고 원문 보기')}</div></section>` : ''}`;
}

export const vaultPage = () => `${recordsPart()}
<section class="nrt-group"><h4>백업</h4>
<p class="nrt-hint">설정과 ‘모든 채팅’, ‘이 캐릭터’ 서책을 파일 하나로 받아요. 고친 문장도 들어가고, API 연결은 들어가지 않아요. ‘이 채팅’ 서책은 그 채팅 파일에 이미 들어 있어요.</p>
<div class="nrt-row">${button('backup-save', '백업 파일 받기')}${button('backup-open', '백업 불러오기')}<input type="file" accept=".json,application/json" data-backup hidden></div></section>
<section class="nrt-group"><h4>처음으로 되돌리기</h4>
<p class="nrt-hint">무엇을 지울지 다음 창에서 골라요.</p>
<div class="nrt-row">${button('reset', '초기화…')}</div></section>`;

const fail = error => toastr.error(error.message, '나랏말', { escapeHtml: true });

export async function openRecords(file) {
    try {
        const records = readRecords(await file.text());
        const chat = ctx().getCurrentChatId();
        const { all, fresh, taken, unsure } = matchRecords(records);
        if (!fresh && !taken && unsure) throw new Error(`똑같은 글이 여러 번 나와서 어느 번역인지 알 수 없어요. 그런 글 ${unsure}개는 그대로 두었어요.`);
        if (!fresh && !taken) throw new Error(`파일의 번역 ${all}개 가운데 이 채팅과 원문이 같은 것이 없어요.`);
        const element = dialog(`<h3>번역 기록 불러오기</h3><p>파일에 번역 ${all}개가 있어요. 이 채팅에서 새로 채울 글은 ${fresh}개, 이미 번역이 있는 글은 ${taken}개예요.</p>${unsure ? `<p>똑같은 글이 여러 번 나와서 어느 번역인지 알 수 없는 ${unsure}개는 그대로 둬요.</p>` : ''}
${field('이미 번역이 있으면', `<select class="text_pole">${options({ keep: '지금 번역 두기', replace: '파일의 번역으로 바꾸기' }, 'keep')}</select>`, '답변 번역을 바꾸면 지금 번역은 그 메시지의 이전 번역에 남아요. 번역 글이 똑같으면 역주와 풀이만 파일 것으로 바꿔요.')}`);
        if (!await popup(element, '불러오기', { wide: false }).show() || ctx().getCurrentChatId() !== chat) return;
        const count = await applyRecords(records, element.querySelector('select').value === 'replace');
        toastr.success(`번역 ${count}개를 넣었어요.`, '나랏말');
    } catch (error) {
        fail(error);
    }
}

export async function openBackup(file) {
    try {
        const backup = readBackup(await file.text());
        const count = countBackup(backup);
        const element = dialog(`<h3>백업 불러오기</h3><p>캐릭터 ${count.characters}명, 말씨 ${count.cards}개, 낱말 ${count.words}개가 들어 있어요.</p>
${field('불러오는 방법', `<select class="text_pole">${options({ add: '없는 것만 더하기', replace: '백업한 때로 모두 바꾸기' }, 'add')}</select>`, '더하기는 지금 있는 것을 건드리지 않아요. 모두 바꾸기는 지금 설정과 서책을 지우고 백업 내용으로 바꿔요. 되돌릴 수 없으니 먼저 지금 것을 백업해 두세요.')}`);
        if (!await popup(element, '불러오기', { wide: false }).show()) return;
        applyBackup(backup, element.querySelector('select').value === 'replace');
        saveSettings();
        toastr.success('백업을 불러왔어요.', '나랏말');
    } catch (error) {
        fail(error);
    }
}

const RESETS = {
    chat: ['이 채팅의 나랏말 데이터 모두', '번역과 함께 ‘이 채팅’ 서책과 이 채팅의 언어를 지워요.'],
    settings: ['나랏말 설정 모두', '설정과 ‘모든 채팅’, 모든 캐릭터의 서책을 처음으로 돌려요. 채팅에 있는 번역은 남아요.'],
};

async function reset() {
    const open = ctx().getCurrentChatId();
    const choices = Object.entries(RESETS).filter(([key]) => open || key === 'settings');
    const element = dialog(`<h3>초기화</h3>${choices.map(([key, [label, hint]], index) => `<label class="nrt-tick"><input type="radio" name="nrt-reset" value="${key}"${index ? '' : ' checked'}><span>${label}<small>${hint}</small></span></label>`).join('')}
<p class="nrt-hint">번역을 지우면 ${OWN_BACK}</p><p class="nrt-hint">되돌릴 수 없어요. 필요하면 먼저 기록 파일이나 백업 파일을 받아 두세요.</p>`);
    if (!await popup(element, '초기화', { wide: false }).show()) return;
    if (element.querySelector('input:checked').value === 'settings') {
        if (!await ctx().Popup.show.confirm('정말 모든 설정을 지울까요?', '모든 캐릭터의 서책에 적어 둔 말씨와 낱말도 사라져요.', ERASE)) return;
        ctx().extensionSettings[KEY] = {};
        settings();
        saveSettings();
    } else {
        if (ctx().getCurrentChatId() !== open) return;
        delete ctx().chatMetadata[KEY];
        await saveChatScope();
        await wipeRecords();
    }
    toastr.success('초기화했어요.', '나랏말');
}

/** Removes and offers the way back for a moment. */
async function removeAndTell(messages) {
    const gone = [];
    const count = await removeTranslations(messages, gone);
    if (!count) return;
    toastr.success(`번역 ${count}개를 지웠어요. 누르면 되돌려요.`, '나랏말', { timeOut: 10000, onclick: async () => {
        const back = await restoreTranslations(gone);
        if (back) toastr.success(`번역 ${back}개를 되돌렸어요.`, '나랏말');
        else toastr.info('그 사이 채팅이나 글이 바뀌어서 되돌리지 못했어요.', '나랏말');
    } });
}

export async function askRemove(message) {
    const record = recordOf(message);
    if (!record) return;
    if (!await ctx().Popup.show.confirm('이 번역을 지울까요?', `${record.direction === 'out' ? OWN_BACK : '원문만 남아요.'} 이전 번역도 함께 지워져요. 지운 뒤 뜨는 알림을 누르면 되돌려요.`, ERASE)) return;
    await removeAndTell([message]);
}

async function pickRemove() {
    const list = translated();
    if (!list.length) return void toastr.info('지금 화면에 보이는 답변에는 번역이 없어요. 넘겨 둔 다른 답변의 번역은 모두 지우기로 지워요.', '나랏말');
    const rows = list.map(message => ({ message, text: stripMarkers(recordOf(message).text), group: recordOf(message).direction }));
    const chosen = await pickMessages({
        title: '지울 번역 고르기', ok: '고른 번역 지우기', noun: '번역', rows, groups: { in: 'AI 답변', out: '내 글' },
        hint: `최근 메시지부터 보여요. 원문은 남아요. 지운 뒤 뜨는 알림을 누르면 되돌려요.${rows.some(row => row.group === 'out') ? ` ${OWN_BACK}` : ''}`,
    });
    if (chosen) await removeAndTell(chosen);
}

async function wipeAll() {
    const chat = ctx().getCurrentChatId();
    const { char, user } = countRecords();
    if (!await ctx().Popup.show.confirm(`이 채팅의 나랏말 번역 ${char + user}개를 모두 지울까요?`, `넘겨 둔 다른 답변의 번역까지 지우고 원문만 남겨요.${user ? ` ${OWN_BACK}` : ''} 되돌릴 수 없으니 필요하면 먼저 기록 파일을 받아 두세요.`, ERASE)) return;
    if (ctx().getCurrentChatId() !== chat) return;
    await wipeRecords();
    toastr.success('이 채팅의 번역을 모두 지웠어요.', '나랏말');
}

async function emptyPast() {
    const chat = ctx().getCurrentChatId();
    if (!await ctx().Popup.show.confirm('이전 번역만 비울까요?', `지금 보이는 번역은 그대로 두고, 메시지마다 보관한 이전 번역 ${countPast()}개를 지워요. 채팅 파일이 작아져요. 되돌릴 수 없어요.`, ERASE)) return;
    if (ctx().getCurrentChatId() !== chat) return;
    await clearPast();
    toastr.success('이전 번역을 비웠어요.', '나랏말');
}

/** A notebook file from someone else, added to the notebook that is open. */
export async function openShare(file, book) {
    try {
        const extra = readShare(await file.text());
        const scope = openBook(book, true);
        if (!await popup(dialog(`<h3>서책 불러오기</h3><p>낱말 ${extra.words.length}개, 말씨 ${extra.cards.length}개가 들어 있어요. ‘${BOOKS[book]}’ 서책에 없는 것만 더하고, 이미 적은 것은 그대로 둬요.</p>
<p class="nrt-hint">지시문과 금지어는 비어 있는 칸에만 넣어요. 남이 쓴 지시문은 번역 모델에 그대로 전달되니 불러온 뒤 한 번 읽어 보세요.</p>`), '불러오기', { wide: false }).show()) return;
        if (openBook(book, true) !== scope) throw new Error('그 사이 다른 채팅으로 옮겨서 불러오지 못했어요.');
        const before = scope.words.length + scope.cards.length;
        addMissing(scope, extra);
        await saveBook(book);
        toastr.success(`새로 ${scope.words.length + scope.cards.length - before}개를 더했어요.`, '나랏말');
    } catch (error) {
        fail(error);
    }
}

export const saveShare = book => saveFile('naratmal-book', makeShare(openBook(book)));

async function clearOthers() {
    const { char, user } = countForeign();
    const chat = ctx().getCurrentChatId();
    const element = dialog(`<h3>다른 확장의 번역 지우기</h3><p>AI 메시지 ${char}개를 원문으로 되돌려요. 나랏말 번역은 그대로 있어요.</p>
${user ? `<label class="nrt-tick"><input type="checkbox"${char ? '' : ' checked'}><span>내 메시지 ${user}개도 지우기<small>내가 한국어로 쓴 글이 사라지고 AI에게 보낸 글만 남을 수 있어요.</small></span></label>` : ''}
<p class="nrt-hint">화면에 보이는 글을 바꾸는 다른 확장의 내용도 함께 지워져요. 되돌릴 수 없어요.</p>`);
    if (!await popup(element, '지우기', { wide: false }).show() || ctx().getCurrentChatId() !== chat) return;
    await clearForeign(Boolean(element.querySelector('input')?.checked));
    toastr.success('다른 확장의 번역을 지웠어요.', '나랏말');
}

export const vaultActions = {
    'records-save': () => saveFile('naratmal-records', makeRecords().text),
    'records-pick': pickRemove,
    'records-wipe': wipeAll,
    'records-past': emptyPast,
    'records-adopt': async () => toastr.success(`번역 ${await adoptForeign()}개를 가져왔어요.`, '나랏말'),
    'records-clear': clearOthers,
    'backup-save': () => saveFile('naratmal', makeBackup()),
    reset,
};

import { ctx, renameCharacter, settings } from './src/store.js';
import { cancel, isBusy, isUnwanted, keepTyped, markButtons, recordOf, refresh, toggle, translateMessage, translateOutgoing, whenChanged } from './src/messages.js';
import { createInputButton, refreshInputButton, takeDraft } from './src/input.js';
import { adopt } from './src/records.js';
import { askRemove, createPanel, openCompare, refreshCount, refreshPanel, runBulk, toggleFootnote } from './src/ui.js';

const BUTTONS = `
<div class="mes_button nrt-toggle fa-solid fa-language" title="나랏말로 번역"></div>
<div class="mes_button nrt-again nrt-needs fa-solid fa-rotate" title="다시 번역" hidden></div>
<div class="mes_button nrt-compare nrt-needs fa-solid fa-scale-balanced" title="원문과 비교하고 고치기" hidden></div>
<div class="mes_button nrt-remove nrt-needs fa-solid fa-eraser" title="번역만 지우기" hidden></div>`;

function addButtons(root) {
    for (const holder of root.querySelectorAll('.extraMesButtons')) {
        if (!holder.querySelector('.nrt-toggle')) holder.insertAdjacentHTML('afterbegin', BUTTONS);
    }
}

function markAll() {
    const { chat } = ctx();
    const root = document.getElementById('chat');
    addButtons(root);
    for (const element of root.querySelectorAll('.mes[mesid]')) {
        const message = chat[Number(element.getAttribute('mesid'))];
        if (message) markButtons(element, message);
    }
    refreshCount();
}

async function onClick(event) {
    const target = event.target.closest?.('.nrt-toggle, .nrt-again, .nrt-compare, .nrt-remove, .nrt-fn, .custom-nrt-fn');
    const element = target?.closest('#chat .mes[mesid]');
    if (!element) return;
    const message = ctx().chat[Number(element.getAttribute('mesid'))];
    if (!message) return;
    if (target.matches('.nrt-fn, .custom-nrt-fn')) {
        toggleFootnote(target, recordOf(message));
    } else if (target.matches('.nrt-remove')) {
        await askRemove(message);
    } else if (!settings().enabled) {
        toastr.info('나랏말이 꺼져 있어요. 확장 설정에서 켜 주세요.', '나랏말');
    } else if (target.matches('.nrt-toggle')) {
        if (isBusy(message)) cancel(message);
        else {
            // Another translator shows what the user typed here: keep those words and turn to the sent text.
            if (message.is_user && !recordOf(message) && message.extra?.display_text) adopt({ message, extra: message.extra, mes: message.mes });
            await toggle(message);
        }
    } else if (target.matches('.nrt-again')) {
        if (recordOf(message)?.manual && !await ctx().Popup.show.confirm('다시 번역할까요?', '직접 고친 번역은 비교 화면의 이전 번역에 남아요.', { okButton: '다시 번역', cancelButton: '취소' })) return;
        await translateMessage(message, { force: true });
    } else {
        await openCompare(message);
    }
}

function registerCommands() {
    const { SlashCommandParser, SlashCommand, SlashCommandArgument, ARGUMENT_TYPE } = ctx();
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'naratmal',
        callback: async (_, value) => {
            const { chat } = ctx();
            const raw = String(value ?? '').trim();
            const message = raw ? chat[Number(raw)] : chat.findLast(item => !item.is_user && !item.is_system);
            if (!message) toastr.warning('그 번호의 메시지가 없어요.', '나랏말');
            else if (!settings().enabled) toastr.info('나랏말이 꺼져 있어요.', '나랏말');
            else if (recordOf(message)) await translateMessage(message, { force: true });
            else await toggle(message);
            return '';
        },
        unnamedArgumentList: [SlashCommandArgument.fromProps({ description: '메시지 번호 (비우면 마지막 답변)', typeList: ARGUMENT_TYPE.NUMBER, isRequired: false })],
        helpString: '메시지를 나랏말로 번역해요. 예: <code>/naratmal 12</code>',
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'naratmal-all',
        callback: async (_, value) => {
            const who = String(value ?? '').trim() || 'char';
            if (['char', 'user', 'all'].includes(who)) await runBulk(who);
            else toastr.warning('char, user, all 중에 하나를 적어 주세요.', '나랏말');
            return '';
        },
        unnamedArgumentList: [SlashCommandArgument.fromProps({ description: 'char(답변), user(내 글), all(모두). 비우면 답변', typeList: ARGUMENT_TYPE.STRING, isRequired: false })],
        helpString: '아직 번역하지 않은 글을 한꺼번에 번역해요. 예: <code>/naratmal-all user</code>',
    }));
}

function listen() {
    const { eventSource, eventTypes } = ctx();
    const fresh = new Set();
    const auto = () => settings().enabled && settings().autoIn;

    // Rendering also happens when old messages are loaded; only newly received ones are translated by themselves.
    eventSource.on(eventTypes.MESSAGE_RECEIVED, id => { fresh.add(Number(id)); });
    eventSource.on(eventTypes.CHARACTER_MESSAGE_RENDERED, id => {
        // A continued or regenerated reply may still carry the translation of its earlier text.
        if (!recordOf(ctx().chat[id])) refresh(Number(id), false);
        markAll();
        if (!fresh.delete(Number(id)) || !auto()) return;
        const message = ctx().chat[id];
        if (message) translateMessage(message);
    });
    // Awaited by SillyTavern, so generation starts after the translation is in place.
    eventSource.on(eventTypes.MESSAGE_SENT, async id => {
        const message = ctx().chat[id];
        if (!settings().enabled || !message?.is_user) return;
        const draft = takeDraft(message);
        if (draft?.typed) await keepTyped(message, draft.typed);
        else if (settings().autoOut && !draft) await translateOutgoing(message);
    });
    eventSource.on(eventTypes.USER_MESSAGE_RENDERED, markAll);
    eventSource.on(eventTypes.MESSAGE_SWIPED, id => {
        const message = ctx().chat[id];
        if (!message) return;
        if (recordOf(message)) refresh(id, false);
        else if (auto() && !isUnwanted(message) && !message.is_user && message.swipes?.[message.swipe_id] && message.swipes[message.swipe_id] === message.mes) translateMessage(message);
        markAll();
    });
    eventSource.on(eventTypes.MESSAGE_UPDATED, id => { refresh(Number(id), auto()); });
    eventSource.on(eventTypes.CHAT_CHANGED, () => {
        fresh.clear();
        markAll();
        refreshPanel();
        refreshInputButton();
    });
    for (const type of ['MESSAGE_DELETED', 'MESSAGE_SWIPE_DELETED']) if (eventTypes[type]) eventSource.on(eventTypes[type], markAll);
    if (eventTypes.MORE_MESSAGES_LOADED) eventSource.on(eventTypes.MORE_MESSAGES_LOADED, markAll);
    if (eventTypes.CHARACTER_RENAMED) eventSource.on(eventTypes.CHARACTER_RENAMED, renameCharacter);
    for (const type of ['CONNECTION_PROFILE_CREATED', 'CONNECTION_PROFILE_DELETED', 'CONNECTION_PROFILE_UPDATED', 'CONNECTION_PROFILE_LOADED']) {
        if (eventTypes[type]) eventSource.on(eventTypes[type], refreshPanel);
    }
}

ctx().eventSource.on(ctx().eventTypes.APP_READY, () => {
    addButtons(document.getElementById('message_template') ?? document.createElement('div'));
    createPanel();
    createInputButton();
    whenChanged(refreshCount);
    markAll();
    listen();
    registerCommands();
    document.addEventListener('click', onClick);
});

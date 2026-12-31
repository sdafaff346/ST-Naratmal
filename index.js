import { ctx, renameCharacter, settings } from './src/store.js';
import { cancel, isBusy, isUnwanted, keepTyped, markButtons, recordOf, refresh, shownText, toggle, translateMessage, translateOutgoing, whenChanged } from './src/messages.js';
import { toggleFootnote } from './src/footnotes.js';
import { placeIcons } from './src/icons.js';
import { createInputButton, refreshInputButton, takeDraft } from './src/input.js';
import { adopt } from './src/records.js';
import { askAgain, createPanel, refreshCount, refreshPanel, runBulk } from './src/panel.js';
import { copy } from './src/parts.js';
import { loadRegexes } from './src/panels.js';
import { askRemove } from './src/vault.js';
import { again, foldAll, followSheet, pickWord, pressHat, pressMore, whenOutdated } from './src/sheet.js';

function markAll() {
    const { chat } = ctx();
    const root = document.getElementById('chat');
    placeIcons(root);
    for (const element of root.querySelectorAll('.mes[mesid]')) {
        const message = chat[Number(element.getAttribute('mesid'))];
        if (message) markButtons(element, message);
    }
    refreshCount();
}

async function onClick(event) {
    const target = event.target.closest?.('.nrt-hat, .nrt-extra, .nrt-fn, .custom-nrt-fn');
    const element = target?.closest('#chat .mes[mesid]');
    if (!element) return;
    const message = ctx().chat[Number(element.getAttribute('mesid'))];
    if (!message) return;
    if (target.matches('.nrt-fn, .custom-nrt-fn')) {
        toggleFootnote(target, recordOf(message));
    } else if (target.matches('.nrt-remove')) {
        await askRemove(message);
    } else if (target.matches('.nrt-copy')) {
        if (await copy(shownText(message))) toastr.success('보이는 글을 복사했어요.', '나랏말', { timeOut: 1500 });
        else toastr.warning('이 브라우저에서는 복사하지 못했어요.', '나랏말');
    } else if (target.matches('.nrt-view')) {
        if (recordOf(message)) await toggle(message);
    } else if (!settings().enabled) {
        toastr.info('나랏말이 꺼져 있어요. 확장 설정에서 켜 주세요.', '나랏말');
    } else if (isBusy(message)) {
        cancel(message);
    } else if (target.matches('.nrt-again')) {
        await again(message);
    } else if (target.matches('.nrt-word')) {
        await pickWord(message);
    } else if (target.matches('.nrt-another')) {
        if (recordOf(message)) pressMore(message, element);
    } else {
        // Another translator shows what the user typed here: keep those words.
        if (message.is_user && !recordOf(message) && message.extra?.display_text) adopt({ message, extra: message.extra, mes: message.mes });
        if (recordOf(message)) await pressHat(message, element);
        else await toggle(message);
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
            const [who = 'char', count = '0'] = String(value ?? '').trim().replace(/^(?=\d)/, 'char ').split(/\s+/).filter(Boolean);
            if (['char', 'user', 'all'].includes(who) && /^\d+$/.test(count)) await runBulk(who, Number(count));
            else toastr.warning('char, user, all 중에 하나를 적고, 최근 것만 옮기려면 개수를 붙여 주세요. 예: char 20', '나랏말');
            return '';
        },
        unnamedArgumentList: [SlashCommandArgument.fromProps({ description: 'char(답변), user(내 글), all(모두). 비우면 답변. 뒤에 개수를 적으면 최근 것만', typeList: ARGUMENT_TYPE.STRING, isRequired: false })],
        helpString: '아직 번역하지 않은 글을 한꺼번에 번역해요. 예: <code>/naratmal-all user</code>, 최근 20개만 <code>/naratmal-all char 20</code>',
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
        followSheet(ctx().chat[id]);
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
        // The open sheet belongs to the answer that was swiped away.
        followSheet(message);
        if (recordOf(message)) refresh(id, false);
        else if (auto() && !isUnwanted(message) && !message.is_user && message.swipes?.[message.swipe_id] && message.swipes[message.swipe_id] === message.mes) translateMessage(message);
        markAll();
    });
    eventSource.on(eventTypes.MESSAGE_UPDATED, id => { refresh(Number(id), auto()); });
    eventSource.on(eventTypes.CHAT_CHANGED, () => {
        fresh.clear();
        foldAll();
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
    placeIcons(document.getElementById('message_template') ?? document.createElement('div'));
    createPanel();
    createInputButton();
    whenOutdated(askAgain);
    loadRegexes();
    whenChanged(message => {
        followSheet(message);
        refreshCount();
    });
    markAll();
    listen();
    registerCommands();
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', event => {
        if (event.target.matches?.('.nrt-hat, .nrt-extra') && ['Enter', ' '].includes(event.key)) {
            event.preventDefault();
            onClick(event);
        }
    });
});

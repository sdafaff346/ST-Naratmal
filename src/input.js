// The button in the message box: Korean becomes the language of the chat, a second press brings the Korean back.

import { ctx, languages, settings } from './store.js';
import { bare, translateText } from './messages.js';
import { stripMarkers } from './footnotes.js';
import { isAlready, languageCode, languageLabel } from './language.js';
import { HAT } from './mascot.js';

/** The last translated input: { chat, source, text }. Kept until it is sent, so the screen can show what was typed. */
let draft = null;
let running = null;

const box = () => document.getElementById('send_textarea');
/** Whether the box holds the translation made in this chat, so that the typed words can come back. */
const canReturn = () => Boolean(draft) && draft.chat === ctx().getCurrentChatId() && box().value === draft.text;
const flat = text => text.replace(/\s+/g, ' ').trim();

function put(text) {
    box().value = text;
    // SillyTavern resizes the box and saves the unsent text on this event.
    box().dispatchEvent(new Event('input', { bubbles: true }));
}

export function refreshInputButton() {
    const button = document.getElementById('nrt-input');
    if (!button) return;
    const back = !running && canReturn();
    button.hidden = !settings().enabled || !settings().inputIcon;
    button.className = `interactable${running ? ' fa-solid fa-spinner fa-spin-pulse' : back ? ' fa-solid fa-rotate-left' : ''}`;
    button.innerHTML = running || back ? '' : HAT;
    button.title = running ? '번역 취소' : back ? '내가 쓴 글로 되돌리기' : `쓴 글을 ${languageLabel(languages().model)}로 번역`;
    button.setAttribute('aria-label', button.title);
}

export async function translateInput() {
    if (running) {
        running.abort();
        return;
    }
    const chat = ctx().getCurrentChatId();
    const source = box().value;
    if (canReturn()) {
        put(draft.source);
        draft = null;
        refreshInputButton();
        return;
    }
    const { model } = languages();
    if (!source.trim()) return void toastr.info('입력창에 번역할 글을 먼저 써 주세요.', '나랏말');
    if (source.trimStart().startsWith('/')) return void toastr.info('슬래시 명령은 번역하지 않아요.', '나랏말');
    if (isAlready(bare(source), languageCode(model))) return void toastr.info(`이미 ${languageLabel(model)}로 쓴 글이에요.`, '나랏말');
    const mine = running = new AbortController();
    refreshInputButton();
    try {
        const result = await translateText({ name: ctx().name1, is_user: true, mes: source }, source, mine.signal);
        // Sent, edited or moved to another chat while waiting: what is in the box now belongs to the user.
        if (result.nothing || ctx().getCurrentChatId() !== chat || box().value !== source) return;
        draft = { chat, source, text: stripMarkers(result.text) };
        put(draft.text);
    } catch (error) {
        if (error.name !== 'AbortError') toastr.error(`쓴 글은 그대로 있어요. ${error.message}`, '입력창 번역 실패', { escapeHtml: true });
    } finally {
        running = null;
        refreshInputButton();
    }
}

/**
 * What is known about a message that was just sent: null when it was typed as it is.
 * typed is filled only when the translation was not changed by hand.
 */
export function takeDraft(message) {
    const sent = draft;
    if (!sent) return null;
    draft = null;
    refreshInputButton();
    const text = ctx().substituteParams?.(sent.text) ?? sent.text;
    if (sent.chat !== ctx().getCurrentChatId()) return null;
    if (flat(text) === flat(message.mes)) return { typed: sent.source };
    // Something new was typed instead, or the translation was edited before sending.
    return isAlready(message.mes, languageCode(languages().target)) ? null : { typed: '' };
}

export function createInputButton() {
    const send = document.getElementById('send_but');
    if (!send || document.getElementById('nrt-input')) return;
    const button = document.createElement('div');
    button.id = 'nrt-input';
    button.tabIndex = 0;
    button.setAttribute('role', 'button');
    send.before(button);
    button.addEventListener('click', translateInput);
    box().addEventListener('input', refreshInputButton);
    refreshInputButton();
}

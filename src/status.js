import { ctx } from './store.js';

const WORDS = { translate: '옮기는 중이에요', review: '한 번 더 살펴보는 중이에요', longer: '답이 길어서 다시 받는 중이에요', spare: '예비 모델로 옮기는 중이에요' };

/** Milliseconds per request, learned from the ones before: models differ a lot in speed. */
const pace = { fixed: 5000, letter: 9 };

/** The model sends its answer in one piece, so the bar follows the usual time and only fills up when the work is done. */
export const expectedShare = (elapsed, usual) => .95 * (1 - Math.exp(-2 * elapsed / Math.max(1, usual)));

/** The small line above a message. Redrawn by nobody else, so it survives message re-rendering. */
export function showStatus(message, onCancel) {
    let element = null;
    let timer = 0;
    const length = message.mes.length;
    const place = () => {
        const id = ctx().chat.indexOf(message);
        const text = document.querySelector(`#chat .mes[mesid="${id}"] .mes_text`);
        if (!text) return null;
        text.parentElement.querySelectorAll(':scope > .nrt-status').forEach(item => item.remove());
        element = document.createElement('div');
        element.className = 'nrt-status';
        element.setAttribute('role', 'status');
        element.style.color = getComputedStyle(text).color;
        text.before(element);
        return element;
    };
    const draw = (state, words, button, action) => {
        clearInterval(timer);
        if (!element?.isConnected && !place()) return;
        element.replaceChildren();
        element.dataset.state = state;
        const label = document.createElement('span');
        label.className = 'nrt-status-text';
        label.textContent = words;
        element.append(label);
        if (button) {
            const control = document.createElement('button');
            control.type = 'button';
            control.className = 'nrt-status-button';
            control.textContent = button;
            control.addEventListener('click', action);
            element.append(control);
        }
    };
    /** Fills from one step to the next; `from` and `to` are shares of the whole job. */
    const fill = (from, to, usual) => {
        if (!element) return;
        const bar = document.createElement('div');
        bar.className = 'nrt-gauge';
        bar.setAttribute('aria-hidden', 'true');
        const level = bar.appendChild(document.createElement('i'));
        element.append(bar);
        const start = Date.now();
        const move = () => {
            if (!bar.isConnected) return clearInterval(timer);
            level.style.width = `${((from + (to - from) * expectedShare(Date.now() - start, usual)) * 100).toFixed(1)}%`;
        };
        level.style.width = `${(from * 100).toFixed(1)}%`;
        requestAnimationFrame(move);
        timer = setInterval(move, 250);
    };
    const close = () => {
        clearInterval(timer);
        element?.remove();
    };
    const began = Date.now();
    let steps = 1;
    /** The running step, kept so that it can be shown again after a pause. */
    let now = { words: WORDS.translate, from: 0, to: 1, usual: pace.fixed + length * pace.letter };
    const run = () => {
        draw('run', now.words, '취소', onCancel);
        fill(now.from, now.to, now.usual);
    };
    run();
    return {
        close,
        step({ step, index, total, passes = 1 }) {
            const at = index * passes + (step === 'review' ? 1 : 0);
            steps = total * passes;
            if (!at && steps === 1 && step === 'translate') return;
            now = { words: total > 1 ? `${WORDS[step]} (${index + 1}/${total})` : WORDS[step], from: at / steps, to: (at + 1) / steps, usual: pace.fixed + length / total * pace.letter };
            run();
        },
        /** @param {number} seconds until the busy model is asked again; 0 when that happens */
        wait(seconds) {
            if (seconds) draw('run', `모델이 바빠요. ${seconds}초 뒤에 다시 해요`, '취소', onCancel);
            else run();
        },
        done(leftover, missed, spare) {
            const spent = (Date.now() - began) / steps;
            pace.letter = Math.min(60, Math.max(1, pace.letter * .5 + Math.max(0, spent - pace.fixed) / Math.max(200, length) * .5));
            const words = [leftover.length && `금지어가 남아 있어요: ${leftover.join(', ')}`, missed.length && `사전과 다르게 옮겼어요: ${missed.join(', ')}`].filter(Boolean).join(' / ');
            if (words) {
                draw('done', words, '닫기', close);
                return;
            }
            clearInterval(timer);
            if (!element?.isConnected) return;
            const level = element.querySelector('.nrt-gauge i');
            if (level) level.style.width = '100%';
            element.dataset.state = 'done';
            element.querySelector('.nrt-status-button')?.remove();
            element.querySelector('.nrt-status-text').textContent = spare ? '예비 모델로 옮겼어요' : '다 옮겼어요';
            const shown = element;
            setTimeout(() => shown.remove(), 900);
        },
        fail(reason, retry) {
            draw('fail', `옮기지 못했어요. ${reason}`, '다시', () => { close(); retry(); });
        },
    };
}

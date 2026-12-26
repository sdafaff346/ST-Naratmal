import { ctx, settings } from './store.js';
import { mascot } from './mascot.js';

const WORDS = { translate: '옮기는 중이에요', review: '한 번 더 살펴보는 중이에요' };

/** The small line above a message. Redrawn by nobody else, so it survives message re-rendering. */
export function showStatus(message, onCancel) {
    let element = null;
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
        if (!element?.isConnected && !place()) return;
        element.replaceChildren();
        element.dataset.state = state;
        if (settings().mascot) element.insertAdjacentHTML('beforeend', mascot(state, settings().motion));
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
    const close = () => element?.remove();
    draw('run', WORDS.translate, '취소', onCancel);
    return {
        close,
        step({ step, index, total }) {
            draw('run', total > 1 ? `${WORDS[step]} (${index + 1}/${total})` : WORDS[step], '취소', onCancel);
        },
        done(leftover, missed) {
            const words = [leftover.length && `금지어가 남아 있어요: ${leftover.join(', ')}`, missed.length && `사전과 다르게 옮겼어요: ${missed.join(', ')}`].filter(Boolean).join(' / ');
            if (words) {
                draw('done', words, '닫기', close);
                return;
            }
            draw('done', '다 옮겼어요');
            const shown = element;
            setTimeout(() => shown?.remove(), 1600);
        },
        fail(reason, retry) {
            draw('fail', `길을 잃었어요. ${reason}`, '다시', () => { close(); retry(); });
        },
    };
}

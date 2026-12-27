// The colt in a gat. Drawn by hand as SVG: one caramel face with five moods (calm, idle, run, done, fail). It never has a mouth; the eyes do the talking.

const both = shape => `${shape}<g transform="matrix(-1 0 0 1 200 0)">${shape}</g>`;
const EYES = {
    calm: '<circle cx="73" cy="111" r="6.600" fill="#3a2418"/>',
    idle: '<path d="M66 111q7 5.500 14 0" class="nrt-line"/>',
    done: '<path d="M66 114q7-9 14 0" class="nrt-line"/>',
    fail: '<path d="m68 106 10 5-10 5" class="nrt-line"/>',
};
const EXTRAS = {
    idle: '<text x="158" y="52" class="nrt-z">z</text><text x="174" y="34" class="nrt-z nrt-z2">z</text>',
};

/** The gat alone, in one colour: the sign of 나랏말 on messages and beside the send button. */
export const HAT = '<svg class="nrt-gat-sign" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m7.800 14.500.9-9q.2-2 2-2h2.600q1.800 0 2 2l.9 9z"/><ellipse cx="12" cy="14.800" rx="11.500" ry="2.900"/><path d="M6.500 18.200q1.200 3.600 5.500 3.600t5.500-3.600" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linecap="round"/></svg>';

export function mascot(state = 'idle', motion = true) {
    return `<svg class="nrt-colt nrt-${state}${motion ? ' nrt-motion' : ''}" viewBox="26 20 142 164" aria-hidden="true" focusable="false"><g class="nrt-face">
<path d="M85 66C65 60 49 72 50 92 35 98 33 117 43 126 35 138 42 154 56 155c8 8 22 8 30-1z" fill="#7d4a2b"/>
<path d="M100 60c30 0 43 16 43 38v52H57V98c0-22 13-38 43-38z" fill="#d6935a"/>
<path d="M80 62h40v12c0 14-8 22-20 22s-20-8-20-22z" fill="#7d4a2b"/>
<rect x="49" y="128" width="102" height="52" rx="26" fill="#f8e3cb"/>
${both(EYES[state] ?? EYES.calm)}${both('<ellipse cx="82" cy="149" rx="3.800" ry="4.400" fill="#9a633f"/>')}${EXTRAS[state] ?? ''}
<g class="nrt-gat">${both('<path d="M54 67C49 48 52 33 59 26q4-4 8 0c10 10 15 25 15 41z" fill="#d6935a"/><path d="M61 67c-3-15-2-24 2-30 8 8 11 18 11 30z" fill="#efc49c"/>')}<ellipse cx="100" cy="67" rx="59" ry="8.500" class="nrt-brim"/><path d="m82 66 2.500-27q.7-8 8.500-8h14q7.800 0 8.500 8l2.500 27q-18 7-36 0z" class="nrt-crown"/></g>
</g></svg>`;
}

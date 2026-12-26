// The colt in a gat. Drawn by hand as SVG, one body with four moods: idle, run, done, fail.

const FACES = {
    idle: '<path d="M43 26q2.5 2 5 0" class="nrt-line"/>',
    run: '<circle cx="45.5" cy="25" r="2.1" fill="#2a1c16"/><circle cx="46.2" cy="24.3" r=".7" fill="#fff"/>',
    done: '<path d="M43 26q2.5-3.4 5 0" class="nrt-line"/>',
    fail: '<path d="m43.4 23.2 4 3.6m0-3.6-4 3.6" class="nrt-line"/>',
};
const PROPS = {
    idle: '<text x="57" y="13" class="nrt-z">z</text><text x="61" y="7" class="nrt-z nrt-z2">z</text>',
    run: '<g class="nrt-scroll"><rect x="47" y="35.5" width="13" height="5.4" rx="2.4" fill="#f8efd9" stroke="#8a6a45" stroke-width=".9"/><path d="M53.5 35.3v5.8" stroke="#b5453c" stroke-width="1.8"/></g>',
    done: '<g class="nrt-scroll"><path d="M45 37h15v13H45z" fill="#f8efd9" stroke="#8a6a45" stroke-width=".9"/><path d="M48 41h9M48 44h9M48 47h5.5" stroke="#8a6a45" stroke-width="1.1" stroke-linecap="round"/><rect x="43.6" y="35" width="17.8" height="3" rx="1.5" fill="#b5453c"/><rect x="43.6" y="49" width="17.8" height="3" rx="1.5" fill="#b5453c"/></g>',
    fail: '<path d="M56.5 15q3.6 4.6 0 6-3.6-1.4 0-6z" fill="#7fb8dc"/>',
};

export function mascot(state = 'idle', motion = true) {
    return `<svg class="nrt-colt nrt-${state}${motion ? ' nrt-motion' : ''}" viewBox="0 0 68 58" aria-hidden="true" focusable="false">
<g class="nrt-body">
<path class="nrt-tail" d="M12 34C4 32 2 39 3 47c3-1 4-3 5-5 0 3 0 5-1 8 6-3 8-9 8-14z" fill="#4c3025"/>
<g fill="#a96b3d"><rect class="nrt-leg nrt-leg2" x="17" y="42" width="5" height="12" rx="2.3"/><rect class="nrt-leg nrt-leg1" x="33" y="42" width="5" height="12" rx="2.3"/></g>
<path d="M11 37c0-7 6-9 14-9h12c6 0 7 6 5 12-2 5-7 7-15 7-10 0-16-3-16-10z" fill="#c98a54"/>
<g fill="#c98a54"><rect class="nrt-leg nrt-leg1" x="13" y="42" width="5.4" height="13" rx="2.5"/><rect class="nrt-leg nrt-leg2" x="29" y="42" width="5.4" height="13" rx="2.5"/></g>
<g class="nrt-head">
<path d="M27 37c-1-10 1-22 12-23 8-.6 12 4 13.5 9 3.600 1 6.500 4 6 7.500-.5 3.600-4 5-8 4.500-4 0-7 1-9 4-4 4-13 4-14.500-2z" fill="#c98a54"/>
<path d="M50.500 24.600c4 .2 8 2.600 7.900 6-.2 3.400-4 4.700-7.900 4.200-3.300-.4-4.600-2.600-4.500-5 .1-2.700 1.800-5.300 4.500-5.200z" fill="#f3dcc0"/>
<circle cx="55.300" cy="28.600" r=".9" fill="#7b4c33"/><path d="M50 32.200q2.200 1.300 4.300.2" class="nrt-line"/>
<ellipse cx="42.500" cy="30" rx="2.300" ry="1.400" fill="#e59a7d" opacity=".75"/>
${FACES[state] ?? FACES.idle}
<path d="M38 13c-9 0-15 8-14.500 21 0 2 2 3 3.500 1.500 3-2 1.500-5 3-7.500 2-3 1-5 3.500-7.500 2-2.500 5-3.500 4.500-7.500z" fill="#4c3025"/>
<path d="M33 17.500c-3.500-2.500-5-6-4.300-9.500 3.800.8 6.800 3.300 8 7.500z" fill="#c98a54"/><path d="M33.300 15.600c-1.600-1.500-2.700-3.200-3-5.200 2 .8 3.700 2.300 4.600 4.500z" fill="#e8ab86"/>
<g class="nrt-gat"><ellipse cx="42" cy="13.500" rx="16" ry="3.700" fill="#24242c" opacity=".92"/><ellipse cx="42" cy="13" rx="13" ry="2.400" fill="#4b4b58" opacity=".55"/><path d="M36 13V4.800C36 2.700 48 2.700 48 4.800V13c-2 1.500-10 1.500-12 0z" fill="#24242c"/><path d="M36 11.200c3 1.300 9 1.300 12 0" stroke="#b5453c" stroke-width="1.300" fill="none"/><path d="M34 16c1 8 4 14 8 19" stroke="#24242c" stroke-width=".8" fill="none"/></g>
</g>
${PROPS[state] ?? ''}
</g></svg>`;
}

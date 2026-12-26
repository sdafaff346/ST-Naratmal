// Script-based language detection. Good enough to choose which notes to send;
// the model itself decides the exact language.

const EN_WORDS = /\b(the|and|you|that|is|was|with|for|this|have|not|are|it's|i'm|don't|what|his|her|she|he|they|of|to|in|my|your|me|we|just|ain't|gonna|yo|bro|lol)\b/gi;
const OTHER_LATIN = /[àâçèêëîïôœùûñ¿¡ãõäöüßåæøąćęłńśźżčďěňřšťůžğışțșăőűđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

const count = (text, pattern) => (text.match(pattern) ?? []).length;

export function scriptCounts(text) {
    return {
        hangul: count(text, /[가-힣ㄱ-ㆎ]/g),
        kana: count(text, /[ぁ-ゖァ-ヺー]/g),
        han: count(text, /[\u3400-\u9fff]/g),
        latin: count(text, /[a-zA-ZÀ-ɏḀ-ỿ]/g),
        letters: count(text, /\p{L}/gu),
    };
}

/** Codes of every language that plays a real part in the text: ko, ja, zh, en, other. */
export function detectLanguages(text) {
    const c = scriptCounts(text);
    if (!c.letters) return [];
    const found = [];
    const share = value => value / c.letters;
    if (c.kana >= 2 && share(c.kana + c.han) > 0.1) found.push('ja');
    else if (c.han >= 2 && share(c.han) > 0.1) found.push('zh');
    if (share(c.hangul) > 0.1) found.push('ko');
    if (share(c.latin) > 0.15) {
        const words = count(text, /[a-zA-ZÀ-ɏḀ-ỿ']+/g);
        const english = count(text, EN_WORDS);
        const foreign = OTHER_LATIN.test(text);
        if (english / words > (foreign ? 0.12 : 0.06) || (!foreign && words < 6)) found.push('en');
        else found.push('other');
    }
    const known = c.hangul + c.kana + c.han + c.latin;
    if (share(c.letters - known) > 0.15) found.push('other');
    return found.length ? [...new Set(found)] : ['other'];
}

const NAMES = {
    ko: ['korean', '한국어', '한국말', 'ko'],
    en: ['english', '영어', 'en'],
    ja: ['japanese', '일본어', 'ja', '日本語'],
    zh: ['chinese', '중국어', 'zh', '中文'],
};

export function languageCode(name) {
    const value = String(name).trim().toLowerCase();
    for (const [code, names] of Object.entries(NAMES)) {
        if (names.some(item => value === item || (item.length > 2 && value.includes(item)))) return code;
    }
    return 'other';
}

/** True when the text is already (almost entirely) in the target language. */
export function isAlready(text, target) {
    const c = scriptCounts(text);
    if (!c.letters) return true;
    if (target === 'ko') return c.hangul / c.letters > 0.8;
    if (target === 'ja') return c.kana / c.letters > 0.3;
    if (target === 'zh') return c.kana === 0 && c.han / c.letters > 0.8;
    if (target === 'en') return detectLanguages(text).join() === 'en';
    return false;
}

/** Catches refusals and untranslated echoes. Only judged when the script makes it certain. */
export function looksUntranslated(output, target) {
    const c = scriptCounts(output);
    if (c.letters < 12) return false;
    if (target === 'ko') return c.hangul / c.letters < 0.25;
    if (target === 'ja') return c.kana / c.letters < 0.1;
    if (target === 'zh') return c.han / c.letters < 0.25;
    return c.hangul / c.letters > 0.5;
}

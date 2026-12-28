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

/** What the model is told -> what the user sees. */
export const LANGUAGES = {
    Korean: '한국어',
    'American English': '영어 (미국식)',
    'British English': '영어 (영국식)',
    'Australian English': '영어 (호주식)',
    English: '영어 (구분 없이)',
    Japanese: '일본어',
    'Simplified Chinese': '중국어 (간체)',
    'Traditional Chinese (Taiwan)': '중국어 (번체·대만)',
    'Spanish (Spain)': '스페인어 (스페인)',
    'Latin American Spanish': '스페인어 (중남미)',
    French: '프랑스어',
    German: '독일어',
    Italian: '이탈리아어',
    'Brazilian Portuguese': '포르투갈어 (브라질)',
    'European Portuguese': '포르투갈어 (포르투갈)',
    Russian: '러시아어',
    Vietnamese: '베트남어',
    Thai: '태국어',
    Indonesian: '인도네시아어',
};
export const languageLabel = name => LANGUAGES[name] ?? name;

const NAMES = {
    ko: ['korean', '한국어', '한국말', 'ko'],
    en: ['english', '영어', 'en'],
    ja: ['japanese', '일본어', 'ja', '日本語'],
    zh: ['chinese', '중국어', 'zh', '中文'],
    fr: ['french', '프랑스어'],
    de: ['german', '독일어'],
    es: ['spanish', '스페인어'],
    pt: ['portuguese', '포르투갈어'],
    it: ['italian', '이탈리아어'],
    id: ['indonesian', '인도네시아어'],
    vi: ['vietnamese', '베트남어'],
    ru: ['russian', '러시아어'],
    th: ['thai', '태국어'],
};

/** Small words that carry every sentence of a language written in Latin letters. */
const SMALL = Object.fromEntries(Object.entries({
    en: 'the and you that is was with for this have not are of to in my your it he she they we what',
    fr: 'le la les un une des du de et est je tu il elle nous vous ne pas que qui dans pour sur avec ce cette mon ton son',
    de: 'der die das und ist ich du er sie es wir nicht ein eine den dem mit auf zu für von war habe hat auch noch',
    es: 'el la los las un una de y es yo tú que no en por para con su mi está pero como más qué lo se',
    pt: 'o a os as um uma de e é eu você que não em por para com seu minha está mas como mais do da no na',
    it: 'il lo la gli un una di e è io tu che non in per con suo mia sono ma come più del della nel ho',
    id: 'yang dan di ke dari ini itu aku kamu dia tidak dengan untuk ada saya kau akan sudah adalah pada',
}).map(([code, words]) => [code, new Set(words.split(' '))]));

/** The Latin-letter language whose small words fill the text most, or '' when none stands out. */
function latinLanguage(text) {
    const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
    if (words.length < 3) return '';
    const [best, next] = Object.entries(SMALL).map(([code, small]) => ({ code, share: words.filter(word => small.has(word)).length / words.length })).sort((a, b) => b.share - a.share);
    return best.share >= .2 && best.share > next.share ? best.code : '';
}

/** Which of the languages without notes of their own a text is in; empty when that is unclear. */
export function finerLanguage(text) {
    const latin = latinLanguage(text);
    return [...(latin && latin !== 'en' ? [latin] : []), ...['ru', 'th', 'vi'].filter(code => scriptCounts(text).letters && isAlready(text, code))];
}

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
    if (target === 'en') return detectLanguages(text).join() === 'en' && ['', 'en'].includes(latinLanguage(text));
    if (target === 'ru') return count(text, /\p{Script=Cyrillic}/gu) / c.letters > 0.8;
    if (target === 'th') return count(text, /\p{Script=Thai}/gu) / count(text, /[\p{L}\p{M}]/gu) > 0.7;
    if (target === 'vi') return c.latin / c.letters > 0.8 && count(text, /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi) / c.letters > 0.08;
    if (Object.hasOwn(SMALL, target)) return c.latin / c.letters > 0.8 && latinLanguage(text) === target;
    return false;
}

/** Catches refusals and untranslated echoes. Only judged when the script makes it certain. */
export function looksUntranslated(output, target) {
    const c = scriptCounts(output);
    if (c.letters < 12) return false;
    if (target === 'ko') return c.hangul / c.letters < 0.25;
    if (target === 'ja') return c.kana / c.letters < 0.1;
    if (target === 'zh') return c.han / c.letters < 0.25;
    return (target === 'en' ? c.letters - c.latin : c.hangul) / c.letters > 0.5;
}

// Small starter dictionary of expressions that are easily taken literally.
// Only entries found in the message are sent. Meanings are hints; context decides.

const EN = {
    'no cap': 'honestly, not lying', 'cap': 'a lie (slang); check context', 'bet': 'okay, deal, "you\'re on" (slang)', 'lowkey': 'kind of, secretly', 'highkey': 'openly, very much',
    'finna': 'about to', 'deadass': 'completely serious', 'bussin': 'extremely tasty', 'slaps': 'is excellent (music, food)', 'mid': 'mediocre (slang)', 'sus': 'suspicious',
    'rizz': 'charm in flirting', 'simp': 'someone overly devoted to a crush', 'ghosted': 'cut off contact without a word', 'slay': 'did brilliantly, looks amazing (slang)', 'ate that': 'did it perfectly (slang)',
    'delulu': 'delusional, half-joking', 'the ick': 'sudden loss of attraction', 'salty': 'bitter, sulky (slang)', 'extra': 'over the top (slang)', 'shook': 'stunned', 'spill the tea': 'share the gossip',
    'throw shade': 'insult indirectly', 'throwing shade': 'insulting indirectly', 'touch grass': 'get off the internet, get real', 'main character energy': 'acting like the star of the story', 'living rent free': 'constantly on one\'s mind', 'rent-free': 'constantly on one\'s mind',
    'red flag': 'warning sign in a person', 'glow up': 'dramatic improvement in looks or life', 'hits different': 'feels special', 'it\'s giving': 'it has the vibe of', 'understood the assignment': 'did exactly what was needed',
    'bless your heart': 'Southern US; often polite contempt or pity', 'fixing to': 'Southern US: about to', 'fixin\' to': 'Southern US: about to', 'might could': 'Southern US: might be able to', 'wicked good': 'New England: really good', 'hella': 'California: very, a lot of',
    'y\'all': 'you (plural), friendly Southern or AAE tone', 'jawn': 'Philadelphia: thing, any noun', 'buggin\'': 'acting crazy', 'trippin\'': 'overreacting, being unreasonable', 'my bad': 'sorry, my mistake', 'for real for real': 'truly, seriously',
    'plead the fifth': 'refuse to answer (US Fifth Amendment)', 'monday morning quarterback': 'someone who criticises with hindsight', 'hail mary': 'desperate last attempt (football)', 'drop the ball': 'fail at a responsibility', 'dropped the ball': 'failed at a responsibility', 'ballpark figure': 'rough estimate',
    'out of left field': 'completely unexpected', 'touch base': 'check in briefly', 'full court press': 'all-out effort', 'slam dunk': 'sure success', 'three strikes': 'last chance used up', 'on deck': 'next in line',
    'drink the kool-aid': 'believe blindly', 'drank the kool-aid': 'believed blindly', 'jump the shark': 'pass its peak and get silly', 'jumped the shark': 'passed its peak and got silly', 'go postal': 'fly into a violent rage', 'not my first rodeo': 'I have experience with this',
    'break a leg': 'good luck', 'spill the beans': 'reveal a secret', 'bite the bullet': 'endure something unpleasant', 'under the weather': 'slightly ill', 'pull my leg': 'tease, joke with me', 'pulling my leg': 'teasing me', 'beat around the bush': 'avoid the point',
    'cold feet': 'loss of nerve', 'butt dial': 'call by accident', 'third wheel': 'unwanted extra person with a couple', 'friend zone': 'being seen only as a friend', 'wingman': 'friend who helps with flirting', 'netflix and chill': 'invitation to have sex',
    'senior year': 'final school year (US)', 'homecoming': 'US autumn school event with game and dance', 'valedictorian': 'top graduating student (US)', 'greek life': 'fraternities and sororities', 'spring break': 'US student holiday week in March or April',
    'goat': 'greatest of all time when written G.O.A.T. or said as praise', 'smh': 'shaking my head', 'iykyk': 'if you know, you know', 'tbh': 'to be honest', 'ngl': 'not gonna lie', 'istg': 'I swear to God', 'imo': 'in my opinion', 'fr': 'for real',
    'read the room': 'notice the mood', 'big yikes': 'very embarrassing', 'say less': 'got it, no need to explain', 'you do you': 'do as you like', 'i can\'t even': 'speechless with emotion', 'down bad': 'hopelessly infatuated', 'catch these hands': 'threat to fight', 'square up': 'get ready to fight',
    'shorty': 'casual, flirty address or word for a woman (AAE)', 'catch a fade': 'get beaten up in a fist fight', 'on sight': 'the moment I see them (a threat)', 'undefeated': 'casual praise for food or a habit: still the best, nothing beats it', 'stop playing': 'quit messing around', 'pressed': 'worked up, bothered (slang)', 'talkin\' about': 'mocking quote: saying something ridiculous like', 'folded': 'of a person: gave in, caved (slang)', 'ain\'t no': 'there is no (emphatic)', 'looking crazy': 'looking like a fool',
    'wildin\'': 'behaving outrageously', 'wilding': 'behaving outrageously (slang)', 'tweakin\'': 'acting crazy or talking nonsense', 'tweaking': 'acting crazy or talking nonsense (slang)', 'frontin\'': 'putting on an act, pretending', 'fronting': 'putting on an act (slang)', 'cappin\'': 'lying', 'capping': 'lying (slang)', 'rock with': 'like, get along with, support (slang)', 'bustdown': 'covered in diamonds, of a watch or chain', 'shook up': 'rattled', 'drip': 'stylish clothes and jewellery (slang)', 'opps': 'enemies, rivals', 'talk your talk': 'go on, boast, you earned it', 'on god': 'I swear', 'clowning': 'mocking someone, fooling around', 'lame': 'pathetic, uncool', 'big mad': 'really angry, said mockingly', 'played myself': 'made a fool of myself', 'say it with your chest': 'say it loudly and own it', 'who asked': 'nobody wanted your opinion',
};
const JA = {
    'やばい': 'awful or amazing, by context', 'ヤバい': 'awful or amazing, by context', '微妙': 'doubtful, not great', 'ウケる': 'that\'s funny', 'エモい': 'moving, nostalgic', '推し': 'one\'s favourite idol or character', '尊い': 'fan slang: too precious', '草': 'lol when used alone online', 'ワンチャン': 'maybe, with a bit of luck',
    'リア充': 'someone with a full social and love life', '陰キャ': 'gloomy introvert (slang)', '陽キャ': 'outgoing popular type (slang)', 'ツンデレ': 'cold outside, sweet inside', '中二病': 'adolescent delusions of grandeur', '空気を読': 'read the room', '空気読め': 'read the room',
    'よろしくお願いします': 'by situation: nice to meet you, please, thanks in advance', 'お疲れ様': 'greeting for shared work', 'しょうがない': 'it can\'t be helped', '仕方ない': 'it can\'t be helped', '猫をかぶ': 'pretend to be well behaved', '腹が立': 'get angry', '顔が広い': 'know many people', '口が堅い': 'keep secrets', '気が置けない': 'close, needing no reserve', '高嶺の花': 'someone out of reach', '猫の手も借りたい': 'extremely busy', '月が綺麗ですね': 'can be an indirect confession of love', '愛人': 'illicit lover', '告白': 'confession of love', '別に': 'not really, dismissive when alone', '勘弁': 'spare me, give me a break', 'ガチ': 'seriously', 'マジ': 'seriously', 'ドン引き': 'be totally put off', 'うざい': 'annoying', '黒歴史': 'embarrassing past', '脈あり': 'signs of romantic interest', '脈なし': 'no romantic interest',
    'あかん': 'Kansai: no good, must not', 'ほんま': 'Kansai: really', 'めっちゃ': 'very (casual)', 'しんどい': 'exhausting, hard to bear', 'なんでやねん': 'Kansai comeback: why on earth', '好きやねん': 'Kansai: I love you', 'おもろ': 'Kansai: funny', 'いけず': 'Kansai: mean, teasing', 'それな': 'exactly, so true (slang)', 'メンヘラ': 'emotionally unstable, clingy (slang)', '沼': 'an obsession one sinks into, in fan talk', '結構です': 'often a polite refusal', '考えておきます': 'often a polite refusal', '好きにしろ': 'do what you like, often resigned or angry',
};
const KO = {
    '눈치 없': 'tactless, cannot read the room', '눈치 보': 'watch someone\'s mood nervously', '눈치챘': 'noticed, caught on', '오지랖': 'nosiness, meddling', '내로남불': 'double standard: fine when I do it', '갑질': 'abuse of power over someone weaker', '꼰대': 'preachy, condescending older person', '썸 타': 'be flirting before dating', '썸남': 'a guy one is flirting with', '썸녀': 'a girl one is flirting with', '썸을': 'the stage of flirting before dating', '밀당': 'playing hard to get, push and pull', '심쿵': 'heart skipping a beat',
    '설레': 'heart flutters with excitement', '콩깍지': 'love-blind', '현타': 'sudden cold return to reality', '멘붕': 'mental breakdown, freaking out', '킹받': 'infuriating, half-joking', '빡치': 'be pissed off (vulgar)', '꿀잼': 'super fun', '노잼': 'boring', '존맛': 'insanely tasty (vulgar)', '대박': 'wow, amazing, or no way',
    '찐친': 'real close friend', '갓생': 'a super-disciplined, productive life', '억까': 'hating or blaming for no good reason', '뇌절': 'overdoing a joke until it is annoying', '팩폭': 'brutal truth', '손절': 'cut someone off', '읽씹': 'leave on read', '안읽씹': 'leave unread on purpose', '잠수 타': 'disappear, ghost',
    '어그로': 'attention-seeking provocation', '금수저': 'born rich', '흙수저': 'born poor', '갑분싸': 'the mood suddenly died', '츤데레': 'cold outside, warm inside', '답정너': 'someone who wants only the answer they already decided', '존버': 'hang on stubbornly (vulgar)', '인싸': 'popular, sociable person', '아싸': 'outsider, loner, when said of a person', '라면 먹고 갈래': 'can be an invitation to stay the night',
    '국수 먹': 'can mean attending a wedding', '김칫국': 'counting chickens before they hatch', '바람맞': 'be stood up', '바람피': 'cheat on a partner', '한턱': 'treat everyone to a meal', '발이 넓': 'know many people', '손이 크': 'be generous with amounts', '입이 무거': 'can keep a secret', '입이 가벼': 'cannot keep a secret', '간이 크': 'be daring',
    '눈이 높': 'have high standards', '콧대': 'pride, haughtiness', '뒤통수': 'betrayal, when hit from behind figuratively', '발등에 불': 'be in urgent trouble', '애가 타': 'be sick with worry', '속이 터': 'be frustrated to bursting', '정이 들': 'grow attached', '정떨어': 'lose all affection', '미운 정': 'fondness born of quarrels', '수고하': 'by situation: thanks, bye, keep it up',
    '고생했': 'you worked hard, thank you', '밥 한번 먹': 'often just a friendly goodbye', '시원하': 'refreshing; of hot soup or a massage: deeply satisfying', '답답': 'frustrating, stifling', '어이없': 'dumbfounded by absurdity', '억울': 'feel wronged', '서운': 'hurt by someone close', '애교': 'cute, coaxing charm', '삐졌': 'be sulking', '우리 집': 'my home',
    '우리 엄마': 'my mom', '우리 남편': 'my husband',
};
const ZH = {
    'yyds': 'the greatest ever', 'xswl': 'laughing to death', 'awsl': 'dying of cuteness', 'u1s1': 'to be fair', 'nsdd': 'you are right', '520': 'I love you (sound pun) when used as a message', '666': 'awesome, skilled', '233': 'laughter', '绝绝子': 'amazing or terrible, exaggerated', '破防': 'emotionally broken through', '内卷': 'exhausting pointless competition', '躺平': 'opting out of the rat race', '摆烂': 'letting things go to ruin on purpose',
    '社死': 'dying of public embarrassment', '凡尔赛': 'humblebrag', '绿茶': 'fake-innocent manipulative person, when said of people', '白莲花': 'fake saintly person', '渣男': 'man who toys with women', '舔狗': 'someone who grovels to a crush', '海王': 'a player dating many at once', '吃瓜': 'watch the drama as a bystander', '打脸': 'be proved wrong publicly', '吃醋': 'be jealous', '戴绿帽': 'be cheated on', '呵呵': 'cold or sarcastic laugh online', '牛逼': 'badass (vulgar)', '卧槽': 'strong vulgar exclamation', '沙雕': 'silly, goofy', '种草': 'make someone want a product', '佛系': 'indifferent, unbothered', '双标': 'double standards', '翻车': 'fail badly', '上头': 'be hooked, carried away', '撩': 'flirt with',
    '半斤八两': 'both equally bad', '画蛇添足': 'spoil by adding too much', '对牛弹琴': 'talk to deaf ears', '守株待兔': 'wait idly for luck', '自相矛盾': 'contradict oneself', '七上八下': 'be anxious', '乱七八糟': 'a complete mess', '马马虎虎': 'so-so, careless', '走火入魔': 'cultivation gone wrong; obsessed', '爱人': 'spouse', '栓q': 'speechless "thank you", ironic', '芭比q': 'done for, finished (sound pun)', 'emo了': 'feeling down', '显眼包': 'attention-grabbing goofball', '松弛感': 'effortless calm', '嘴硬': 'refuse to admit it', '傲娇': 'cold outside, sweet inside', '拿捏': 'have someone wrapped around one\'s finger', '下头': 'instant turn-off', '集美': 'girl friends (sound pun on 姐妹)', '服了': 'I give up, unbelievable', '随便你': 'do what you like, often annoyed', '讨厌': 'hate; coy "you\'re awful" when flirting', '小三': 'the other woman or man', '东西': 'thing; an insult when said of a person',
};

/** Languages without a table of their own above, by code. Only what a dictionary would get wrong. */
const MORE = {
    fr: {
        'chelou': 'weird, shady (slang, from louche)', 'relou': 'annoying (slang, from lourd)', 'meuf': 'woman, girlfriend (slang)', 'keuf': 'cop (slang)', 'kiffe': 'love, really enjoy (slang)', 'kiffer': 'to love, to really enjoy (slang)',
        'le seum': 'being bitter or pissed off', 'un lapin': 'with poser: stand someone up', 'truc de ouf': 'something crazy', 'laisse tomber': 'forget it', 'n\'importe quoi': 'nonsense, whatever', 'du coup': 'so, then; often a mere filler',
        'wesh': 'hey, yo (street)', 'bof': 'meh', 'le cafard': 'with avoir: feel blue', 'ça marche': 'okay, deal', 'j\'en peux plus': 'I can\'t take it any more; also of laughing',
    },
    es: {
        'mola': 'is cool (Spain)', 'guay': 'cool (Spain)', 'tío': 'dude (Spain); or uncle', 'me flipa': 'I love it, it blows my mind (Spain)', 'no manches': 'no way, come on (Mexico)', 'güey': 'dude, or idiot (Mexico)', 'wey': 'dude, or idiot (Mexico)',
        'chido': 'cool (Mexico)', 'la neta': 'the truth, honestly (Mexico)', 'boludo': 'idiot, or friendly dude (Argentina)', 'me da igual': 'I don\'t care', 'calabazas': 'with dar: turn someone down', 'qué pasada': 'that is amazing (Spain)',
        'un crack': 'a star, a genius', 'chévere': 'cool (Caribbean, Andes)', 'qué fuerte': 'that is shocking (Spain)', 'mi media naranja': 'my other half',
    },
    pt: {
        'mano': 'bro (Brazil)', 'legal': 'cool, nice; rarely "legal"', 'valeu': 'thanks (Brazil)', 'saudade': 'longing for someone or something that is not here', 'kkk': 'laughter, haha', 'kkkk': 'laughter, haha', 'de boa': 'chill, fine with it',
        'pisar na bola': 'let someone down', 'pisou na bola': 'let someone down', 'viajando na maionese': 'talking nonsense', 'fixe': 'cool (Portugal)', 'gajo': 'guy (Portugal)', 'ficar com': 'can mean a casual fling or making out',
    },
    de: {
        'krass': 'wow, intense, wild', 'digga': 'bro', 'kein bock': 'no desire, can\'t be bothered', 'geil': 'awesome; also horny', 'quatsch': 'nonsense', 'mir wurst': 'I couldn\'t care less', 'auf dem schlauch': 'with stehen: be slow to get it',
        'fremdschämen': 'cringe on someone else\'s behalf', 'tja': 'well... (resigned, a little smug)', 'hab dich lieb': 'love you, for family and friends; weaker than ich liebe dich', 'läuft bei dir': 'you\'re doing great, often ironic', 'doch': 'contradicts a "no"; otherwise only softens or insists',
    },
    it: {
        'che figata': 'how cool', 'magari': 'I wish; or maybe', 'boh': 'dunno', 'in bocca al lupo': 'good luck', 'crepi': 'reply to in bocca al lupo', 'che palle': 'what a pain (vulgar)', 'meno male': 'thank goodness',
        'ti voglio bene': 'I love you, for family and friends', 'raga': 'guys', 'figuraccia': 'making a fool of oneself', 'dai': 'come on; tone decides',
    },
    ru: {
        'кринж': 'cringe', 'краш': 'a crush', 'капец': 'damn, disaster (mild)', 'блин': 'damn (mild); or a pancake', 'да нет': 'not really, no', 'жиза': 'so relatable', 'чувак': 'dude', 'забей': 'forget it, never mind', 'офигеть': 'holy cow (mild)',
        'ни пуха ни пера': 'good luck', 'к чёрту': 'to hell; also the set reply to ни пуха ни пера', 'зашквар': 'disgrace, so embarrassing', 'норм': 'fine, okay',
    },
    id: {
        'wkwk': 'laughter, haha', 'wkwkwk': 'laughter, haha', 'gue': 'I (casual Jakarta)', 'gw': 'I (casual Jakarta)', 'lo': 'you (casual Jakarta)', 'lu': 'you (casual Jakarta)', 'baper': 'taking it to heart, catching feelings', 'gabut': 'bored with nothing to do',
        'bucin': 'a slave to love', 'mager': 'too lazy to move', 'kepo': 'nosy', 'gebetan': 'the person one has a crush on', 'santuy': 'chill', 'jomblo': 'single', 'gercep': 'quick to act',
    },
    vi: {
        'trẻ trâu': 'childish, immature', 'thả thính': 'flirt, drop bait', 'toang': 'ruined, it is over', 'gấu': 'boyfriend or girlfriend; or a bear', 'chém gió': 'talk big, shoot the breeze', 'xõa': 'let loose, party',
    },
    th: {
        '555': 'laughter, haha', 'ปังมาก': 'awesome, a hit', 'แซ่บ': 'tasty and spicy; of people: hot, sassy', 'มโน': 'imagining things, delusional', 'กิ๊ก': 'a casual lover, a side partner', 'งอน': 'sulking at someone close and wanting to be coaxed', 'ฟิน': 'blissful',
    },
};

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LATIN = /^[\p{Script=Latin}\d'\- ]+$/u;
const CYRILLIC = /^[\p{Script=Cyrillic} ]+$/u;

function occurs(source, term) {
    if (CYRILLIC.test(term)) return new RegExp(`(?<!\\p{Script=Cyrillic})${escape(term)}(?!\\p{Script=Cyrillic})`, 'iu').test(source);
    if (!LATIN.test(term)) return source.toLowerCase().includes(term.toLowerCase());
    return new RegExp(`(?<![\\p{Script=Latin}\\d])${escape(term).replace(/-/g, '\\x2d')}(?![\\p{Script=Latin}\\d])`, 'iu').test(source);
}

/** User dictionary lines look like "source = translation or meaning". */
export function parseDictionary(text) {
    return String(text ?? '').split('\n').map(line => {
        const at = line.indexOf('=');
        return at > 0 ? [line.slice(0, at).trim(), line.slice(at + 1).trim()] : null;
    }).filter(entry => entry?.[0] && entry[1]);
}

export function matchUserTerms(source, texts) {
    // Later scopes (character, chat) replace earlier ones.
    const terms = new Map();
    for (const text of texts) for (const [term, meaning] of parseDictionary(text)) terms.set(term.toLowerCase(), [term, meaning]);
    return [...terms.values()].filter(([term]) => occurs(source.replace(/[’]/g, '\''), term)).slice(0, 60);
}

export function matchHints(source, languages) {
    const text = source.replace(/[’]/g, '\'');
    const tables = [languages.includes('en') && EN, languages.includes('ja') && JA, languages.includes('zh') && ZH, languages.includes('ko') && KO, ...languages.map(code => MORE[code])].filter(Boolean);
    const found = tables.flatMap(table => Object.entries(table)).filter(([term]) => occurs(text, term));
    return found.filter(([term]) => !found.some(([other]) => other !== term && other.includes(term))).slice(0, 25);
}

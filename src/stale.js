// Finds translations made before the word book or a voice note changed.

import { hash } from './hash.js';
import { cardNames, describeCard, presentCards } from './cards.js';
import { matchWords, missedWords } from './words.js';
import { seal, withoutSeals } from './seal.js';

const entry = word => `${word.names.join(',')}=${word.accepted.join(',')}`.toLowerCase();
// Another persona name alone is not a change of voice.
const print = (card, user) => hash(user ? describeCard(card).split(user).join('{{user}}') : describeCard(card));
const title = card => cardNames(card)[0].toLowerCase();

/** What a translation was made with, kept beside it. */
export function basis({ source, words, cards, user }) {
    return { book: matchWords(source, words).map(entry), voices: Object.fromEntries(cards.map(card => [title(card), print(card, user)])) };
}

/** @returns {string[]} what changed since; empty when the translation still fits */
export function staleReasons(record, { source, words, cards, speaker, user, skipTags = [] }) {
    const book = new Set(record.book ?? []);
    const find = text => matchWords(text, words).filter(word => !book.has(entry(word)));
    // Code and tags are never translated, so a word found only there is no reason. Checked last because it takes longer.
    const fresh = find(source).length ? find(withoutSeals(seal(source, skipTags).text)) : [];
    // Older translations carry no list of voices, so nothing can be said about those.
    const voices = record.voices ? presentCards(cards, { source, speaker }).filter(card => record.voices[title(card)] !== print(card, user)) : [];
    return [...missedWords(record.text, fresh), ...voices.map(card => `${card.koName || card.name}의 말씨`)];
}

import type { MistakeRecord } from '../types/domain';

export const normalizeAnswer = (text: string) => text.toLowerCase()
  .replace(/[.,!?;:‘’“”"'()]/g, '').replace(/\s+/g, ' ').trim();

const englishSentences = new Intl.Segmenter('en', { granularity: 'sentence' });

export function splitTranslation(mistake: MistakeRecord) {
  const prompts = (mistake.chinese_meaning.match(/[^。！？\r\n]+[。！？]*/g) || [])
    .map((text) => text.trim().replace(/^\d+[.)、]\s*/, '')).filter(Boolean);
  if (!prompts.length || /^\[作文[：:]/.test(prompts[0])) return [];

  const splitReferences = (text: string) => [...englishSentences.segment(text)]
    .map(({ segment }) => segment.trim()).filter(Boolean);
  const basic = splitReferences(mistake.corrected_text);
  const advanced = splitReferences(mistake.advanced_text);
  const original = splitReferences(mistake.original_text);
  return prompts.map((prompt, index) => ({
    prompt,
    references: [basic, advanced].filter((sentences) => sentences.length === prompts.length).map((sentences) => sentences[index]),
    original: original.length === prompts.length ? original[index] : '',
  }));
}

export function findErrorWordIndices(words: string[], segment: string): number[] {
  const searched = normalizeAnswer(segment).split(' ').filter(Boolean);
  if (!searched.length) return [];
  const normalizedWords = words.map(normalizeAnswer);
  const matches = normalizedWords.flatMap((_, index) =>
    searched.every((word, offset) => word === normalizedWords[index + offset]) ? [index] : []);
  if (matches.length !== 1) return [];
  return searched.map((_, offset) => matches[0] + offset);
}

const grammarQuestions = [
  {
    stem: 'The scientist ____ a breakthrough at the conference last year.',
    options: ['has reported', 'reported', 'reports', 'will report'],
    correct: 'reported', explanation: 'last year 表示已結束的過去時間，使用簡單過去式。',
  },
  {
    stem: 'Honest communication is ____ essential part of teamwork.',
    options: ['the', '(不填)', 'an', 'a'],
    correct: 'an', explanation: 'essential 以母音開頭，單數可數名詞 part 前使用 an。',
  },
  {
    stem: 'The results of the experiment ____ the same every time.',
    options: ['are', 'is', 'has been', 'was'],
    correct: 'are', explanation: '主詞是複數 results，使用 are。',
  },
  {
    stem: 'The teacher encouraged us ____ questions after class.',
    options: ['asking', 'ask', 'asked', 'to ask'],
    correct: 'to ask', explanation: 'encourage + 人 + to V 表示鼓勵某人做某事。',
  },
];

export function grammarQuestion(mistake: MistakeRecord, index: number) {
  const correct = mistake.corrected_segment.trim();
  const distractor = mistake.original_segment.trim();
  const words = mistake.corrected_text.trim().split(/\s+/);
  const span = findErrorWordIndices(words, correct);
  if (span.length && correct && distractor && normalizeAnswer(correct) !== normalizeAnswer(distractor)) {
    const stem = [...words.slice(0, span[0]), '____', ...words.slice(span[span.length - 1] + 1)].join(' ');
    if (stem !== '____') {
      return { stem, options: index % 2 === 0 ? [distractor, correct] : [correct, distractor],
        correct, explanation: mistake.error_explanation || mistake.grammar_rule };
    }
  }
  const category = ['Tense Error', 'Article Error', 'Subject-Verb Agreement'].indexOf(mistake.error_category);
  return grammarQuestions[category < 0 ? index % grammarQuestions.length : category];
}

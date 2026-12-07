import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MistakeRecord } from '../types/domain';
import { findErrorWordIndices, grammarQuestion, splitTranslation } from './quizQuestions';

const example = {
  chinese_meaning: '地板很乾淨。窗戶都打開了。',
  original_text: 'The floor are clean. The windows are open.',
  corrected_text: 'The floor is clean. The windows are open.',
  advanced_text: 'The floor looks clean. The windows are open.',
  original_segment: 'are',
  corrected_segment: 'is',
  error_category: 'Subject-Verb Agreement',
  error_explanation: '單數主詞用 is。',
} as MistakeRecord;

test('two translation sentences become two items with their own references', () => {
  const parts = splitTranslation(example);
  assert.deepEqual(parts.map(({ prompt }) => prompt), ['地板很乾淨。', '窗戶都打開了。']);
  assert.equal(parts[0].references[0], 'The floor is clean.');
  assert.equal(parts[1].references[0], 'The windows are open.');
  assert.deepEqual(splitTranslation({ ...example, corrected_text: 'One answer.' })[1].references, ['The windows are open.']);
});

test('find-error identifies the exact multiword span and skips ambiguous repeated spans', () => {
  assert.deepEqual(findErrorWordIndices(['We', 'look', 'forward', 'to', 'meet.'], 'to meet'), [3, 4]);
  assert.deepEqual(findErrorWordIndices(['do', 'it', 'and', 'do', 'it'], 'do it'), []);
});

test('multiple-choice options and answer are generated from the selected stem together', () => {
  const first = grammarQuestion(example, 0);
  const second = grammarQuestion({ ...example, corrected_text: 'They were ready.', corrected_segment: 'were', original_segment: 'was' }, 1);
  assert.deepEqual([first.stem, second.stem], ['The floor ____ clean. The windows are open.', 'They ____ ready.']);
  assert.deepEqual(first.options, ['are', 'is']);
  assert.equal(first.correct, 'is');
  assert.deepEqual(second.options, ['were', 'was']);
  assert.equal(second.correct, 'were');
});

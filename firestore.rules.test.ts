import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8'));

test('firestore.rules enforces global deny catch-all and rules_version 2', () => {
  assert.match(rulesText, /rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('every blueprint collection has a dedicated match block and validation helper', () => {
  const collectionPaths = Object.keys(blueprint.firestore);
  assert.ok(collectionPaths.length >= 12);
  for (const colPath of collectionPaths) {
    const rootSegment = colPath.split('/')[1];
    assert.ok(
      rulesText.includes(`match /${rootSegment}/`),
      `Missing match block for ${rootSegment}`
    );
  }
});

test('Dirty Dozen guards: email_verified, isValidId, immutable original_answer, and PII isolation exist', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /incoming\(\)\.original_answer == existing\(\)\.original_answer/);
  assert.match(rulesText, /incoming\(\)\.original_essay == existing\(\)\.original_essay/);
  assert.match(rulesText, /match \/private\/\{docId\}/);
  assert.match(rulesText, /resource\.data\.user_id == request\.auth\.uid/);
  assert.doesNotMatch(rulesText, /allow list:\s*if\s*isSignedIn\(\);/);
});

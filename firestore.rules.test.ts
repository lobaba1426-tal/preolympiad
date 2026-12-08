import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');

test('firestore.rules enforces default deny and rules_version 2', () => {
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('firestore.rules enforces email_verified on admin and write operations', () => {
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /isBootstrappedAdmin\(\)/);
});

test('firestore.rules isolates users PII and protects exam_keys before submission', () => {
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*allow list: if isAdmin\(\);/);
  assert.match(rules, /match \/exam_keys\/\{examId\}[\s\S]*status in \['submitted', 'finalized'\]/);
});

test('firestore.rules locks terminal finalized attempts and blocks role escalation', () => {
  assert.match(rules, /incoming\(\)\.role == 'student' \|\| isBootstrappedAdmin\(\)/);
  assert.match(rules, /existing\(\)\.status == 'in_progress'[\s\S]*incoming\(\)\.status == 'submitted'/);
  assert.match(rules, /existing\(\)\.status == 'submitted'[\s\S]*incoming\(\)\.status == 'finalized'/);
});

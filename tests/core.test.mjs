import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOptionalIssue, parseRepoSlug, validateBranchName } from '../scripts/lib/github-api.mjs';

test('parseRepoSlug accepts owner/repository', () => {
  assert.deepEqual(parseRepoSlug('octocat/hello-world'), {
    owner: 'octocat', repo: 'hello-world', fullName: 'octocat/hello-world'
  });
});

test('parseRepoSlug rejects malformed input', () => {
  for (const value of ['octocat', 'octocat/hello/world', '../repo', 'owner/']) {
    assert.throws(() => parseRepoSlug(value));
  }
});

test('validateBranchName requires contrib/ and safe ref components', () => {
  assert.equal(validateBranchName('contrib/issue-42-fix-parser'), 'contrib/issue-42-fix-parser');
  assert.throws(() => validateBranchName('main'));
  assert.throws(() => validateBranchName('contrib/foo..bar'));
  assert.throws(() => validateBranchName('contrib/foo//bar'));
  assert.throws(() => validateBranchName('contrib/release.lock'));
});

test('parseOptionalIssue validates positive integer issue numbers', () => {
  assert.equal(parseOptionalIssue('42'), 42);
  assert.equal(parseOptionalIssue(''), null);
  assert.throws(() => parseOptionalIssue('0'));
  assert.throws(() => parseOptionalIssue('4.2'));
});

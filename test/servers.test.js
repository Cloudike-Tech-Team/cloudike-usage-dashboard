import test from 'node:test';
import assert from 'node:assert/strict';
import { serverFromSearch, serverHref } from '../js/lib/servers.js';

test('serverFromSearch: 기본은 공공, ?server=private만 민간', () => {
  assert.equal(serverFromSearch(''), 'gov');
  assert.equal(serverFromSearch('?server=private'), 'private');
  assert.equal(serverFromSearch('?server=gov'), 'gov');
  assert.equal(serverFromSearch('?server=toString'), 'gov');
  assert.equal(serverFromSearch('?server=nope'), 'gov');
});

test('serverHref keeps the current view in the hash', () => {
  assert.equal(serverHref('gov', 'weekly'), './#weekly');
  assert.equal(serverHref('private', 'weekly'), '?server=private#weekly');
  assert.equal(serverHref('private', ''), '?server=private');
});

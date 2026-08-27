import test from 'node:test';
import assert from 'node:assert/strict';

import { createRng, hashString, pickOne, sample, shuffle } from '../src/utils/random.ts';

test('createRng is deterministic and stays inside [0, 1)', () => {
  const a = createRng(1234);
  const b = createRng(1234);
  for (let i = 0; i < 500; i += 1) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1, `value out of range: ${value}`);
  }
});

test('createRng survives a zero seed', () => {
  const rng = createRng(0);
  const values = [rng(), rng(), rng()];
  assert.equal(new Set(values).size, 3);
});

test('different seeds give different streams', () => {
  assert.notEqual(createRng(1)(), createRng(2)());
});

test('shuffle keeps every element and leaves the input alone', () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const frozen = input.slice();
  const out = shuffle(input, createRng(99));
  assert.deepEqual(input, frozen, 'input array was mutated');
  assert.deepEqual(out.slice().sort((x, y) => x - y), frozen);
});

test('shuffle of an empty or single-item list is safe', () => {
  assert.deepEqual(shuffle([], createRng(1)), []);
  assert.deepEqual(shuffle(['only'], createRng(1)), ['only']);
});

test('shuffle actually reorders over many seeds', () => {
  const input = [1, 2, 3, 4, 5, 6];
  const orders = new Set(
    Array.from({ length: 40 }, (_, seed) => shuffle(input, createRng(seed + 1)).join(',')),
  );
  assert.ok(orders.size > 1, 'shuffle produced only one ordering');
});

test('sample never repeats and never over-draws', () => {
  const picked = sample(['a', 'b', 'c'], 10, createRng(7));
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked).size, 3);
  assert.deepEqual(sample(['a'], 0, createRng(7)), []);
  assert.deepEqual(sample([], 3, createRng(7)), []);
});

test('pickOne returns undefined only for an empty pool', () => {
  assert.equal(pickOne([], createRng(3)), undefined);
  assert.equal(pickOne(['x'], createRng(3)), 'x');
});

test('hashString is stable and differentiates', () => {
  assert.equal(hashString('Butterfly'), hashString('Butterfly'));
  assert.notEqual(hashString('Butterfly'), hashString('Butterfl'));
  assert.ok(Number.isInteger(hashString('')));
});

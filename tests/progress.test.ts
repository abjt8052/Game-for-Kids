import test from 'node:test';
import assert from 'node:assert/strict';

import {
  dayKey,
  daysBetween,
  emptyProgress,
  parseProgress,
  recordSession,
} from '../src/state/progress.ts';

const at = (iso: string) => new Date(`${iso}T09:00:00`);

test('dayKey uses the local calendar day', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  assert.equal(dayKey(new Date(2026, 11, 31, 0, 1)), '2026-12-31');
});

test('daysBetween counts whole days and survives junk', () => {
  assert.equal(daysBetween('2026-03-01', '2026-03-02'), 1);
  assert.equal(daysBetween('2026-02-28', '2026-03-01'), 1, 'leap-year aware');
  assert.equal(daysBetween('2026-03-05', '2026-03-05'), 0);
  assert.equal(daysBetween('2026-03-05', '2026-03-01'), -4);
  assert.equal(daysBetween('nonsense', '2026-03-01'), null);
});

test('the first session starts a streak of one', () => {
  const progress = recordSession(emptyProgress, { stars: 3, trajectoryName: 'Farm', at: at('2026-05-01') });
  assert.equal(progress.sessionsCompleted, 1);
  assert.equal(progress.totalStars, 3);
  assert.equal(progress.streak, 1);
  assert.equal(progress.bestStreak, 1);
  assert.equal(progress.lastPlayedDay, '2026-05-01');
  assert.equal(progress.lastTrajectory, 'Farm');
});

test('playing on consecutive days grows the streak', () => {
  let progress = recordSession(emptyProgress, { stars: 2, trajectoryName: 'Farm', at: at('2026-05-01') });
  progress = recordSession(progress, { stars: 3, trajectoryName: 'Space', at: at('2026-05-02') });
  progress = recordSession(progress, { stars: 1, trajectoryName: 'Sea', at: at('2026-05-03') });
  assert.equal(progress.streak, 3);
  assert.equal(progress.bestStreak, 3);
  assert.equal(progress.sessionsCompleted, 3);
  assert.equal(progress.totalStars, 6);
  assert.equal(progress.lastTrajectory, 'Sea');
});

test('a second session on the same day does not double the streak', () => {
  let progress = recordSession(emptyProgress, { stars: 2, trajectoryName: 'Farm', at: at('2026-05-01') });
  progress = recordSession(progress, { stars: 2, trajectoryName: 'Space', at: at('2026-05-01') });
  assert.equal(progress.streak, 1);
  assert.equal(progress.sessionsCompleted, 2, 'but it still counts as a session');
  assert.equal(progress.totalStars, 4);
});

test('a missed day resets the streak but keeps the best', () => {
  let progress = recordSession(emptyProgress, { stars: 3, trajectoryName: 'Farm', at: at('2026-05-01') });
  progress = recordSession(progress, { stars: 3, trajectoryName: 'Space', at: at('2026-05-02') });
  progress = recordSession(progress, { stars: 3, trajectoryName: 'Sea', at: at('2026-05-09') });
  assert.equal(progress.streak, 1);
  assert.equal(progress.bestStreak, 2);
});

test('a nonsense star count cannot corrupt the total', () => {
  const progress = recordSession(emptyProgress, {
    stars: Number.NaN,
    trajectoryName: 'Farm',
    at: at('2026-05-01'),
  });
  assert.equal(progress.totalStars, 0);
});

test('an empty map name keeps the previous one', () => {
  let progress = recordSession(emptyProgress, { stars: 1, trajectoryName: 'Farm', at: at('2026-05-01') });
  progress = recordSession(progress, { stars: 1, trajectoryName: '', at: at('2026-05-02') });
  assert.equal(progress.lastTrajectory, 'Farm');
});

test('parseProgress rebuilds anything that is not a clean record', () => {
  assert.deepEqual(parseProgress(null), emptyProgress);
  assert.deepEqual(parseProgress('not json'), emptyProgress);
  assert.deepEqual(parseProgress([1, 2, 3]), emptyProgress);
  assert.deepEqual(
    parseProgress({ sessionsCompleted: -4, totalStars: 'lots', streak: 2.9, lastTrajectory: '  ' }),
    { ...emptyProgress, streak: 2, bestStreak: 2 },
  );
});

test('parseProgress round-trips a real record', () => {
  const progress = recordSession(emptyProgress, { stars: 3, trajectoryName: 'Farm', at: at('2026-05-01') });
  assert.deepEqual(parseProgress(JSON.stringify(progress)), progress);
});

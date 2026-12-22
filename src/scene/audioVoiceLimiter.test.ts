import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ConcurrentVoiceLimiter,
  MAX_CONCURRENT_VOICES,
} from './audioVoiceLimiter.ts';

test('ConcurrentVoiceLimiter enforces Max Concurrent Voices = 6 and evicts oldest first', () => {
  assert.equal(MAX_CONCURRENT_VOICES, 6);
  const limiter = new ConcurrentVoiceLimiter();
  const disconnected: number[] = [];

  const ids: number[] = [];
  for (let i = 1; i <= 6; i++) {
    ids.push(
      limiter.acquire(() => {
        disconnected.push(i);
      })
    );
  }
  assert.equal(limiter.activeCount, 6);
  assert.equal(disconnected.length, 0);

  // Acquiring a 7th voice stops and disconnects voice #1
  const id7 = limiter.acquire(() => {
    disconnected.push(7);
  });
  assert.equal(limiter.activeCount, 6);
  assert.deepEqual(disconnected, [1]);

  // Releasing an already-evicted voice is a safe no-op
  assert.equal(limiter.release(ids[0]), false);

  // Acquiring an 8th voice evicts voice #2
  limiter.acquire(() => {
    disconnected.push(8);
  });
  assert.equal(limiter.activeCount, 6);
  assert.deepEqual(disconnected, [1, 2]);

  // Natural completion releases #7 cleanly without calling stopAndDisconnect again
  assert.equal(limiter.release(id7), true);
  assert.equal(limiter.activeCount, 5);
  assert.deepEqual(disconnected, [1, 2]);
});

test('ConcurrentVoiceLimiter clearAll stops and disconnects all remaining active voices', () => {
  const limiter = new ConcurrentVoiceLimiter(6);
  const stopped: number[] = [];
  for (let i = 1; i <= 4; i++) {
    limiter.acquire(() => stopped.push(i));
  }
  assert.equal(limiter.activeCount, 4);
  limiter.clearAll();
  assert.equal(limiter.activeCount, 0);
  assert.deepEqual(stopped, [1, 2, 3, 4]);
});

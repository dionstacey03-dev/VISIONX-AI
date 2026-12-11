import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVisionSession, updateVisionSession } from '../src/vision-intelligence.js';

const person = (x, y = 10) => ({ class: 'person', score: 0.9, bbox: [x, y, 40, 60] });

test('keeps a stable track id when an object moves between adjacent frames', () => {
  const session = createVisionSession();
  const first = updateVisionSession(session, [person(10)]);
  const second = updateVisionSession(session, [person(14)]);
  assert.equal(second.tracked[0].id, first.tracked[0].id);
});

test('assigns different ids to different classes and unrelated objects', () => {
  const session = createVisionSession();
  const result = updateVisionSession(session, [
    person(0),
    { class: 'cat', score: 0.8, bbox: [200, 200, 30, 30] },
  ]);
  assert.notEqual(result.tracked[0].id, result.tracked[1].id);
  assert.equal(result.uniqueClasses, 2);
});

test('accumulates session analytics and records per-frame history', () => {
  const session = createVisionSession();
  updateVisionSession(session, [person(0), person(60)], 100);
  const result = updateVisionSession(session, [person(4)], 200);
  assert.equal(result.frames, 2);
  assert.equal(result.objectsSeen, 3);
  assert.deepEqual(result.totals, [{ label: 'person', count: 3 }]);
  assert.deepEqual(result.history.map((frame) => frame.timestamp), [100, 200]);
});

test('bounds recent detection history to prevent unbounded session growth', () => {
  const session = createVisionSession();
  for (let frame = 0; frame < 20; frame += 1) {
    updateVisionSession(session, [], frame);
  }
  const result = updateVisionSession(session, [], 20);
  assert.equal(result.history.length, 12);
  assert.equal(result.history[0].timestamp, 9);
});


test('matches the best set of tracks independently of prediction ordering', () => {
  const session = createVisionSession();
  const first = updateVisionSession(session, [
    { class: 'person', score: 0.9, bbox: [0, 0, 100, 100] },
    { class: 'person', score: 0.9, bbox: [10, 0, 100, 100] },
  ]);
  const firstId = first.tracked[0].id;
  const secondId = first.tracked[1].id;

  const next = updateVisionSession(session, [
    { class: 'person', score: 0.9, bbox: [4, 0, 100, 100] },
    { class: 'person', score: 0.9, bbox: [-2, 0, 100, 100] },
  ]);

  assert.equal(next.tracked[0].id, secondId);
  assert.equal(next.tracked[1].id, firstId);
});

test('does not revive a track after an empty intervening frame', () => {
  const session = createVisionSession();
  const first = updateVisionSession(session, [person(10)]);
  updateVisionSession(session, []);
  const returned = updateVisionSession(session, [person(10)]);

  assert.notEqual(returned.tracked[0].id, first.tracked[0].id);
});

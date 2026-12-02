import assert from 'node:assert/strict';
import test from 'node:test';
import { finishWorkout } from '../js/progression.mjs';
import { createStore, decode, fresh, LEGACY_KEY, SAVE_KEY, validateState } from '../js/storage.mjs';
import { recordSet, startWorkout } from '../js/workout.mjs';

function fixture(entries = {}) {
  const data = new Map(Object.entries(entries));
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  let queue = Promise.resolve();
  const locks = {
    request(_name, write) {
      const result = queue.then(write);
      queue = result.catch(() => {});
      return result;
    },
  };
  return { storage, locks, store: createStore(storage, locks) };
}

function legacyFixture() {
  return {
    pt: 130, xp: { 胸: 10, 背中: 0, 肩: 0, 腕: 0, 腹: 0, 臀部: 0, 脚: 0 },
    aff: 5, visits: 1, rewards: [{ open: true, label: 'ボーナス 30 PT', bonus: 30 }],
    history: [{
      date: '2026/12/01', program: '上半身', note: 'メモ',
      sets: 1, details: [{ i: 0, w: 10, r: 10 }],
    }],
    owned: [], adventures: 0, mult: 1, weights: { 0: 11 }, memos: { 0: '固定' },
    last: { 0: [{ w: 10, r: 10 }] }, body: [{ date: '2026/12/01', kg: 62.5, fat: 18 }],
    session: { program: '上半身', ids: [], sets: [{ i: 0, w: 11, r: 9 }], note: '途中' },
    mode: 'real', intro: false,
  };
}

test('0.2 data, including an in-progress removed exercise, is migrated without changing the original', async () => {
  const old = legacyFixture();
  const raw = JSON.stringify(old);
  const { store, storage } = fixture({ [LEGACY_KEY]: raw });
  const loaded = store.read();
  const { schemaVersion, revision, tempo, voiceRate, ...unchanged } = loaded.state;
  assert.deepEqual(unchanged, old);
  assert.deepEqual([schemaVersion, revision, tempo, voiceRate], [1, 0, {}, 1]);
  const result = await store.commit(loaded, () => true);
  assert.equal(result.snapshot.state.revision, 1);
  assert.equal(storage.getItem(LEGACY_KEY), raw);
  assert.deepEqual(decode(storage.getItem(SAVE_KEY)), result.snapshot.state);
  assert.deepEqual(store.read().state, result.snapshot.state);
});

test('invalid and unsupported saves are kept until an explicit validated replacement', async () => {
  for (const raw of ['{', '{"schemaVersion":9}', JSON.stringify({ ...fresh(), tempo: { 0: [1] } })]) {
    const { store, storage } = fixture({ [SAVE_KEY]: raw, [LEGACY_KEY]: JSON.stringify(legacyFixture()) });
    const loaded = store.read();
    assert.equal(loaded.state, null);
    await assert.rejects(store.commit(loaded, () => true));
    await assert.rejects(store.commit(loaded, null, { schemaVersion: 1 }));
    assert.equal(storage.getItem(SAVE_KEY), raw);
    const result = await store.commit(loaded, null, decode(JSON.stringify(legacyFixture())));
    assert.deepEqual(result.snapshot.state.session, legacyFixture().session);
  }
  assert.equal(validateState({ ...fresh(), xp: { 胸: 1 } }), false);
  assert.equal(validateState({ ...fresh(), session: { program: '上半身', ids: [-1], note: '', sets: [] } }), false);
});

test('concurrent tab writes grant only one completion; stale restore cannot overwrite it', async () => {
  const state = fresh();
  startWorkout(state, '上半身');
  recordSet(state, 0, '10', '10');
  const { store, storage, locks } = fixture({ [SAVE_KEY]: JSON.stringify(state) });
  const other = createStore(storage, locks);
  const left = store.read();
  const right = other.read();
  const finish = draft => finishWorkout(draft, '2026/12/02', () => 0.5);
  const results = await Promise.all([store.commit(left, finish), other.commit(right, finish)]);
  assert.equal(results[0].changed, true);
  assert.equal(results[1].conflict, true);
  assert.equal((await other.commit(right, null, fresh())).conflict, true);
  assert.equal(store.read().state.pt, 100);
  assert.equal(store.read().state.rewards.length, 1);
  assert.equal(store.read().state.session, null);
});

test('storage failure leaves the loaded state intact; an unlocked store cannot write', async () => {
  const { storage, locks } = fixture();
  const unlocked = createStore(storage);
  await assert.rejects(unlocked.commit(unlocked.read(), () => true));
  storage.setItem = () => { throw new Error('保存容量不足'); };
  const store = createStore(storage, locks);
  const snapshot = store.read();
  await assert.rejects(store.commit(snapshot, draft => startWorkout(draft, '上半身')), /保存容量不足/);
  assert.equal(snapshot.state.session, null);
  assert.equal(store.read().state.session, null);
});

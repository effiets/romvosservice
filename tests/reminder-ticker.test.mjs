import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('open reminders scroll without popups and open their own record', () => {
  const element = () => ({
    children: [], style: { setProperty() {} }, scrollWidth: 1200,
    get firstChild() { return this.children[0] },
    appendChild(child) { this.children.push(child) },
    replaceChildren() { this.children = [] },
    setAttribute() {}
  });
  const reminderTrack = element(), reminderTicker = element(), reminderNavCount = element();
  const calls = [];
  const due = { date: '2000-01-01', text: 'Ανάκληση' };
  const data = {
    romvos_simple_reminders: [
      { ...due, id: 'one' }, { ...due, id: 'two' },
      { ...due, done: true }, { ...due, id: 'later', date: '2999-01-01', time: '10:00:00' },
      { ...due, snoozeUntil: '2999-01-01T10:00:00' }
    ],
    romvos_pending_returns: [{ id: 'ret', dueDate: due.date }]
  };
  const window = { addEventListener() {}, editSimpleReminder: id => calls.push(id) };
  const document = {
    readyState: 'loading', addEventListener() {}, createElement: element,
    getElementById(id) {
      assert.notEqual(id, 'romvosInAppBody');
      return { reminderTrack, reminderTicker, reminderNavCount }[id];
    },
    querySelector(selector) { return { click: () => calls.push(selector) } }
  };
  runInNewContext(readFileSync(new URL('../assets/js/legacy-21.js', import.meta.url), 'utf8'),
    { window, document, localStorage: { getItem: key => JSON.stringify(data[key]) } });
  window.romvosAlertTick();
  const group = reminderTrack.firstChild;
  assert.equal(group.children.length, 4);
  assert.equal(reminderNavCount.textContent, group.children.length);
  window.romvosAlertTick();
  assert.equal(reminderTrack.firstChild, group);
  group.children[1].onclick();
  assert.deepEqual(calls, ['nav button[data-tab="reminders"]', 'two']);
  group.children[2].onclick();
  assert.equal(calls.at(-1), 'later');
  data.romvos_simple_reminders = [];
  window.romvosAlertTick();
  assert.equal(reminderTrack.children.length, 0);
  assert.equal(reminderNavCount.style.display, 'none');
  assert.ok(!reminderTicker.hidden);
});

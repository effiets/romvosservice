import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { scheduleRecords, scheduleState } from '../assets/js/schedule-model.mjs';

const script = readFileSync(new URL('../assets/js/attachments.js', import.meta.url), 'utf8');
function fixture() {
  const elements = new Map(), chunks = new Map();
  const element = () => ({ append() {}, appendChild() {}, replaceChildren() {}, closest: () => ({}) });
  const document = { createElement: element, getElementById(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  } };
  const store = {
    async read(id, i) { return chunks.get(id + i); },
    async write(id, i, data) { chunks.set(id + i, data); }
  };
  const service = vm.runInNewContext(script + '\nserviceFiles', {
    document, window: { romvosFileStore: store }, Blob, crypto,
  });
  const editor = service.editor('part');
  const select = (...files) => {
    const input = document.getElementById('partFileInput');
    input.files = files;
    input.onchange();
  };
  return { service, editor, select, chunks, store };
}

test('attachments round trip across chunks, with only references in the schedule', async () => {
  const { editor, service, select, chunks } = fixture();
  const data = new Uint8Array(1024 * 1024).fill(42);
  select(new File([data], 'έλεγχος.pdf'));
  const attachments = await editor.upload();
  assert.equal(chunks.size, 2);
  const records = scheduleRecords({ drafts: [{ id:'d', service: { attachments } }], orders: [{id:'o',kind:'part',attachments}] });
  assert.ok(records.get('module__orders').payload.length < 500);
  const state = scheduleState(records);
  assert.deepEqual(state.orders[0].attachments,state.drafts[0].service.attachments);
  const file = state.orders[0].attachments[0];
  assert.deepEqual(new Uint8Array(await (await service.load(file)).arrayBuffer()), data);
  chunks.clear();
  await assert.rejects(service.load(file));
});

test('rejects empty or oversized selections and resumes interrupted uploads', async () => {
  const { editor, select, store, chunks } = fixture();
  select({size:0});
  select({size:15*1024*1024+1});
  select(...Array(4).fill({size:15*1024*1024}));
  assert.equal((await editor.upload()).length, 0);
  select(new File([new Uint8Array(900000)], 'photo.jpg'));
  const write = store.write;
  store.write = (id, index, data) => { if(index) throw Error('offline'); return write(id,index,data); };
  await assert.rejects(editor.upload(), /offline/);
  assert.equal(chunks.size, 1);
  store.write = (id, index, data) => { assert.equal(index,1); return write(id,index,data); };
  const [file] = await editor.upload();
  assert.equal(chunks.size, 2);
  assert.equal(file.pending, undefined);
  assert.equal(file.uploaded, undefined);
});

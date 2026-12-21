import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../assets/js/' + file, import.meta.url), 'utf8');
const app = read('app.js');
const history = read('contact-history.js').split('(() => {')[0];

function setup() {
  const C = [{ id: 'a', name: 'Customer' }, { id: 'b', name: 'Supplier' }];
  const context = vm.createContext({ C, J: [], D: [], CAND: [], ORDERS: [], E: [], B: {},
    clientKey: text => (text || '').trim().toLowerCase(), eur: amount => amount + ' EUR' });
  vm.runInContext(history + app.slice(app.indexOf('function plannedWorkStatus'), app.indexOf('function removePlannedWorkCharge'))
    + app.slice(app.indexOf('function visitContactId'), app.indexOf('function saveJob(force)')), context);
  return context;
}

test('contact history combines visits and uncharged work without duplicating linked charges', () => {
  const c = setup();
  c.J.push({ client: ' customer ', date: '2026-01-02' });
  c.CAND.push({ id: '1', clientId: 'a', date: '2026-01-03', title: 'Uncharged' });
  c.D.push({ id: '2', clientId: 'a', workRecordId: 'charged', charge: 20, date: '2026-01-01' });
  c.C[0].serviceCharges = [{ workRecordId: 'charged', amount: 20 }];
  const rows = c.contactHistoryEntries(c.C[0]);
  assert.deepEqual(Array.from(rows, r => r.kind), ['work', 'visit', 'work']);
  assert.deepEqual(Array.from(rows[0].lines), ['Uncharged']);
  assert.equal(c.visitContactId('Customer'), 'a');
  c.C.push({ id: 'other', name: 'Customer' });
  assert.equal(c.visitContactId('Customer'), '');
  assert.equal(c.contactHistoryEntries(c.C[0]).length, 2);
  assert.equal(c.contactHistoryEntries(c.C[2]).length, 0);
});

test('each parts order appears once with the relevant price and all its lines', () => {
  const c = setup();
  c.ORDERS.push({ kind: 'part', clientId: 'a', supplierId: 'b', items: [
    { code: 'AA', sell: 1200, buy: 800, quantity: 2, warranty: true }, { code: 'BB' }
  ] }, { kind: 'part', clientId: 'a', code: 'OLD' }, { clientId: 'a' });
  const customer = c.contactHistoryEntries(c.C[0]);
  const supplier = c.contactHistoryEntries(c.C[1]);
  assert.equal(customer.length, 2);
  assert.equal(supplier.length, 1);
  assert.match(customer[0].lines.join(' '), /AA.*Εντός εγγύησης.*12 EUR.*BB/);
  assert.match(supplier[0].lines.join(' '), /AA.*8 EUR.*BB/);
  assert.match(customer[1].lines.join(' '), /OLD/);
});

test('service work and actual visits follow the customer and external participants', () => {
  const c = setup();
  c.D.push({
    id: 'W', clientId: 'a', title: 'Maintenance', service: { '53Stage': 'Σε εξέλιξη', visits: [
      { '34Date': '2026-12-20', '34Result': 'done', '34Notes': 'Visit 1', external: [{ id: 'b' }] },
      { '34Date': '2026-12-21', '34Result': 'done', '34Notes': 'Visit 2' }
    ] }
  });
  const rows = c.contactHistoryEntries(c.C[0]);
  assert.deepEqual(Array.from(rows, r => r.kind), ['visit','visit','work']);
  assert.equal(rows[2].status, 'Σε εξέλιξη');
  const outside = c.contactHistoryEntries(c.C[1]);
  assert.equal(outside.filter(row => row.kind === 'visit').length, 1);
  assert.ok(outside[0].lines.includes('Visit 1'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../assets/js/legacy-11.js', import.meta.url), 'utf8');

test('contact type round-trips both roles and retains unrelated legacy roles', () => {
  const fields = { cliId: { value: '1' }, cliContactType: { value: '' } };
  const window = {};
  vm.runInNewContext(source.slice(source.indexOf('  function contactType('), source.lastIndexOf('  populateFilters619();')), {
    window, q619: id => fields[id], allData619: () => [{ id: '1', contactRoles: ['Προμηθευτής', 'Τεχνικός'] }],
  });
  for (const type of ['Πελάτης', 'Προμηθευτής', 'Πελάτης/Προμηθευτής']) {
    window.setContactRolesToForm(type.split('/'));
    assert.equal(fields.cliContactType.value, type);
    assert.deepEqual(Array.from(window.getContactRolesFromForm()), [...type.split('/'), 'Τεχνικός']);
  }
  fields.cliId.value = '';
  window.setContactRolesToForm([]);
  assert.deepEqual(Array.from(window.getContactRolesFromForm()), ['Πελάτης']);
});

(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog = byId('partDialog');
  const statuses = [];
  const columns = {
    createdAt: 'Ημερομηνία καταχώρισης', code: 'Κωδικός', name: 'Όνομα',
    model: 'Μοντέλο', client: 'Πελάτης', buy: 'Τιμή αγοράς', sell: 'Τιμή πώλησης', status: 'Κατάσταση'
  };
  const money = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
  const compare = new Intl.Collator('el', { numeric: true, sensitivity: 'base' });
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const parts = () => ORDERS.filter(order => order.kind === 'part');
  const clientLabel = c => [c.name, c.storeNo, c.city].filter(Boolean).join(' · ');
  const unset = 'Χωρίς κατάσταση';
  let direction = -1;

  function statusOptions(select, selected, filter = false) {
    const values = new Set([...statuses, ...parts().map(p => p.status).filter(Boolean)]);
    select.replaceChildren();
    if (filter) select.add(new Option('Όλες οι καταστάσεις', '*'));
    select.add(new Option(unset, ''));
    for (const value of values) select.add(new Option(value, value));
    select.value = selected;
    if (select.selectedIndex < 0) select.selectedIndex = 0;
  }

  function contacts(selected) {
    const select = byId('partClient');
    const query = normalize(byId('partSearch').value);
    const matches = C.filter(c => c.id && c.name && candidateContactSearchText(c).includes(query))
      .sort((a, b) => compare.compare(clientLabel(a), clientLabel(b)));
    select.replaceChildren(new Option(matches.length ? 'Επιλογή επαφής' : 'Δεν βρέθηκε επαφή', ''));
    for (const c of matches) select.add(new Option(clientLabel(c), c.id));
    if (selected) select.value = selected;
    else if (query && matches.length === 1) select.selectedIndex = 1;
  }

  function edit(item = {}) {
    byId('partHeading').textContent = item.id ? 'Επεξεργασία παραγγελίας' : 'Νέα παραγγελία';
    for (const key of ['Id', 'Code', 'Name', 'Model', 'Notes']) {
      byId('part' + key).value = item[key.toLowerCase()] ?? '';
    }
    for (const key of ['Buy', 'Sell']) {
      const cents = item[key.toLowerCase()];
      byId('part' + key).value = cents == null ? '' : (cents / 100).toFixed(2).replace('.', ',');
    }
    byId('partSearch').value = '';
    contacts(item.clientId);
    statusOptions(byId('partStatus'), item.status || '');
    byId('partError').textContent = '';
    dialog.showModal();
  }

  function price(id) {
    const value = byId(id).value.trim();
    if (!value) return null;
    if (!/^\d{1,10}([,.]\d{1,2})?$/.test(value)) throw new Error('Συμπλήρωσε μη αρνητική τιμή με έως δύο δεκαδικά ψηφία.');
    const [whole, fraction = ''] = value.split(/[,.]/);
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }

  function save(event) {
    event.preventDefault();
    try {
      const id = byId('partId').value;
      const previous = parts().find(p => p.id === id);
      const client = C.find(c => c.id === byId('partClient').value);
      const code = byId('partCode').value.trim(), name = byId('partName').value.trim();
      if (!code || !name || !client) throw new Error('Συμπλήρωσε κωδικό, όνομα και πελάτη.');
      if (id && !previous) throw new Error('Η παραγγελία δεν υπάρχει πια.');
      const now = new Date().toISOString();
      const item = {
        ...previous, kind: 'part', id: id || uid('PART'), createdAt: previous?.createdAt || now, updatedAt: now,
        code, name, model: byId('partModel').value.trim(), notes: byId('partNotes').value.trim(),
        buy: price('partBuy'), sell: price('partSell'), status: byId('partStatus').value,
        clientId: client.id, clientName: clientLabel(client)
      };
      const next = id ? ORDERS.map(p => p === previous ? item : p) : [item, ...ORDERS];
      const key = 'romvos_supplier_orders', payload = JSON.stringify(next);
      localStorage.setItem(key, payload);
      if (localStorage.getItem(key) !== payload) throw new Error('Η αποθήκευση δεν έγινε. Έλεγξε τη σύνδεση και τα δικαιώματά σου.');
      window.clearPart();
      byId('partsQuery').value = '';
      byId('partsFilter').value = '*';
      renderParts();
    } catch (error) {
      byId('partError').textContent = error.message;
    }
  }

  function renderParts() {
    const filter = byId('partsFilter');
    statusOptions(filter, filter.options.length ? filter.value : '*', true);
    const query = normalize(byId('partsQuery').value);
    const key = byId('partsSort').value;
    const clients = new Map(C.map(c => [c.id, clientLabel(c)]));
    const list = parts().map(p => ({ ...p, client: clients.get(p.clientId) || p.clientName }))
      .filter(p => filter.value === '*' || (p.status || '') === filter.value)
      .filter(p => normalize([p.code, p.name, p.model, p.client, p.notes].join(' ')).includes(query))
      .sort((a, b) => {
        if (a[key] == null || b[key] == null) return Number(a[key] == null) - Number(b[key] == null);
        return direction * (['buy', 'sell'].includes(key) ? a[key] - b[key] : compare.compare(a[key], b[key]));
      });
    const body = byId('partsRows');
    body.replaceChildren();
    if (!list.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = 9;
      cell.textContent = parts().length ? 'Δεν βρέθηκαν παραγγελίες με αυτά τα φίλτρα.' : 'Δεν υπάρχουν ακόμη παραγγελίες ανταλλακτικών.';
    }
    for (const item of list) {
      const row = body.insertRow();
      const amount = cents => cents == null ? '—' : money.format(cents / 100);
      for (const value of [item.code, item.name, item.model, item.client, amount(item.buy), amount(item.sell), item.status || unset, item.notes]) {
        row.insertCell().textContent = value || '—';
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn light';
      button.textContent = 'Επεξεργασία';
      button.onclick = () => edit(item);
      row.insertCell().appendChild(button);
    }
  }

  window.renderParts = renderParts;
  window.clearPart = () => { dialog.close(); byId('partForm').reset(); };
  for (const [key, label] of Object.entries(columns)) byId('partsSort').add(new Option(label, key));
  byId('newPart').onclick = () => edit();
  byId('partCancel').onclick = () => window.clearPart();
  dialog.oncancel = event => { event.preventDefault(); window.clearPart(); };
  byId('partForm').onsubmit = save;
  byId('partSearch').oninput = () => contacts();
  byId('partsQuery').oninput = renderParts;
  byId('partsFilter').onchange = byId('partsSort').onchange = renderParts;
  byId('partsDirection').onclick = event => {
    direction *= -1;
    event.currentTarget.textContent = direction === 1 ? '↑ Αύξουσα' : '↓ Φθίνουσα';
    renderParts();
  };
  document.querySelector('nav [data-tab="parts"]').addEventListener('click', renderParts);
  renderParts();
})();

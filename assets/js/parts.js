(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog = byId('partDialog');
  const files = serviceFiles.editor('part');
  let linkedWork = '';
  const statuses = [
    'Προς ζήτηση τιμής και διαθεσιμότητας',
    'Αναμονή τιμής και διαθεσιμότητας',
    'Προς ενημέρωση πελάτη',
    'Να προχωρήσω σε παραγγελία',
    'Παραγγέλθηκε',
    'Παραλήφθηκε',
    'Προς επεξεργασία',
    'Έτοιμο προς παράδοση',
    'Σε αποστολή',
    'Ολοκλήρωση'
  ];
  const columns = {
    createdAt: 'Ημερομηνία καταχώρισης', code: 'Κωδικός', name: 'Όνομα',
    model: 'Μοντέλο', client: 'Πελάτης', supplier: 'Προμηθευτής', buy: 'Σύνολο αγοράς', sell: 'Σύνολο πώλησης', status: 'Κατάσταση'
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
    if (filter || !selected) select.add(new Option(unset, ''));
    for (const value of values) select.add(new Option(value, value));
    select.value = selected;
    if (select.selectedIndex < 0) select.selectedIndex = 0;
  }

  function contactPicker(search, selectedId, results, role) {
    let active = -1;

    function closeOptions() {
      results.hidden = true;
      search.setAttribute('aria-expanded', 'false');
      search.removeAttribute('aria-activedescendant');
      active = -1;
    }

    function showOptions() {
      const query = selectedId.value ? '' : normalize(search.value);
      const matches = candidateContacts().filter(c => inferContactRoles(c).includes(role)
        && candidateContactSearchText(c).includes(query));
      results.replaceChildren();
      active = -1;
      search.removeAttribute('aria-activedescendant');
      for (const [index, client] of matches.entries()) {
        const option = document.createElement('div');
        option.id = results.id + index;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.textContent = [clientLabel(client), client.address, client.phone].filter(Boolean).join(' · ');
        option.onclick = () => {
          selectedId.value = client.id;
          search.value = clientLabel(client);
          search.setCustomValidity('');
          closeOptions();
        };
        results.appendChild(option);
      }
      if (!matches.length) {
        const empty = document.createElement('div');
        empty.textContent = 'Δεν βρέθηκε επαφή.';
        results.appendChild(empty);
      }
      results.scrollTop = 0;
      results.hidden = false;
      search.setAttribute('aria-expanded', 'true');
    }

    search.onfocus = () => { if (selectedId.value) search.select(); };
    search.onclick = () => { if (results.hidden) showOptions(); };
    search.oninput = () => {
      selectedId.value = '';
      search.setCustomValidity(search.value ? 'Επίλεξε επαφή από τη λίστα.' : '');
      showOptions();
    };
    results.onmousedown = e => e.preventDefault();
    search.onblur = closeOptions;
    search.onkeydown = event => {
      if (event.key === 'Escape' && !results.hidden) {
        event.preventDefault();
        event.stopPropagation();
        closeOptions();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
      if (event.key === 'Enter' && results.hidden) return;
      event.preventDefault();
      if (results.hidden) showOptions();
      const options = results.querySelectorAll('[role=option]');
      if (!options.length) return;
      if (event.key === 'Enter') {
        if (active >= 0 || options.length === 1) options[Math.max(0, active)].click();
        return;
      }
      options[active]?.setAttribute('aria-selected', 'false');
      active = event.key === 'ArrowDown' ? (active + 1) % options.length : (active <= 0 ? options.length : active) - 1;
      options[active].setAttribute('aria-selected', 'true');
      search.setAttribute('aria-activedescendant', options[active].id);
      options[active].scrollIntoView({ block: 'nearest' });
    };

    return (id, fallback) => {
      const contact = C.find(c => c.id === id);
      selectedId.value = id || '';
      search.value = contact ? clientLabel(contact) : fallback || '';
      search.setCustomValidity('');
      closeOptions();
    };
  }

  const setCustomer = contactPicker(byId('partSearch'), byId('partClient'), byId('partCustomers'), 'Πελάτης');
  const setSupplier = contactPicker(byId('partSupplierSearch'), byId('partSupplier'), byId('partSuppliers'), 'Προμηθευτής');

  // Single-part orders from the previous form keep their original values until edited.
  function linesOf(order) {
    if (order.items?.length) return order.items;
    const { code, name, model, buy, sell, quantity = 1, warranty = false } = order;
    return [{ code, name, model, buy, sell, quantity, warranty }];
  }

  const lines = byId('partLines');
  const field = (row, key) => row.querySelector('[name="' + key + '"]');

  function numberLines() {
    Array.from(lines.children).forEach((row, index) => {
      row.querySelector('legend').textContent = 'Ανταλλακτικό ' + (index + 1);
      row.querySelector('button').hidden = lines.children.length === 1;
    });
  }

  function addLine(item = {}) {
    const row = byId('partLineTemplate').content.firstElementChild.cloneNode(true);
    for (const key of ['code', 'name', 'model']) field(row, key).value = item[key] ?? '';
    field(row, 'quantity').value = item.quantity ?? 1;
    field(row, 'warranty').checked = Boolean(item.warranty);
    for (const key of ['buy', 'sell']) {
      field(row, key).value = item[key] == null ? '' : (item[key] / 100).toFixed(2).replace('.', ',');
    }
    row.querySelector('button').onclick = () => {
      if (lines.children.length < 2) return;
      row.remove();
      numberLines();
    };
    lines.appendChild(row);
    numberLines();
    return row;
  }

  function readLine(row) {
    const code = field(row, 'code').value.trim(), name = field(row, 'name').value.trim();
    if (!code || !name) throw new Error('Συμπλήρωσε κωδικό και όνομα σε κάθε ανταλλακτικό.');
    return {
      code, name, model: field(row, 'model').value.trim(), quantity: field(row, 'quantity').valueAsNumber,
      warranty: field(row, 'warranty').checked, buy: price(field(row, 'buy')), sell: price(field(row, 'sell'))
    };
  }

  function edit(item = {}) {
    linkedWork = item.workRecordId || '';
    files.reset(item.attachments);
    byId('partHeading').textContent = item.id ? 'Επεξεργασία παραγγελίας' : 'Νέα παραγγελία';
    byId('partId').value = item.id || '';
    byId('partNotes').value = item.notes || '';
    lines.replaceChildren();
    linesOf(item).forEach(addLine);
    setCustomer(item.clientId, item.clientName);
    setSupplier(item.supplierId, item.supplierName);
    statusOptions(byId('partStatus'), item.id ? item.status || '' : statuses[0]);
    byId('partError').textContent = '';
    dialog.showModal();

  }

  function price(input) {
    const value = input.value.trim();
    if (!value) return null;
    if (!/^\d{1,10}([,.]\d{1,2})?$/.test(value)) throw new Error('Συμπλήρωσε μη αρνητική τιμή με έως δύο δεκαδικά ψηφία.');
    const [whole, fraction = ''] = value.split(/[,.]/);
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }

  async function save(event) {
    event.preventDefault();
    try {
      const id = byId('partId').value;
      const previous = parts().find(p => p.id === id);
      const client = C.find(c => c.id === byId('partClient').value);
      if (!client) throw new Error('Επίλεξε πελάτη.');
      const supplierId = byId('partSupplier').value;
      const supplier = C.find(c => c.id === supplierId);
      const items = Array.from(lines.children, readLine);
      if (id && !previous) throw new Error('Η παραγγελία δεν υπάρχει πια.');
      if (window.romvosServiceBeforeWrite && !window.romvosServiceBeforeWrite()) throw Error('Δεν επιτρέπεται η αποθήκευση αυτή τη στιγμή.');
      dialog.inert = true;
      const attachments = await files.upload();
      if (id && !ORDERS.includes(previous)) throw new Error('Η παραγγελία άλλαξε. Άνοιξε ξανά την εγγραφή.');
      const now = new Date().toISOString();
      const item = {
        ...previous, attachments, workRecordId: linkedWork, kind: 'part', id: id || uid('PART'), createdAt: previous?.createdAt || now, updatedAt: now,
        items, notes: byId('partNotes').value.trim(), status: byId('partStatus').value,
        clientId: client.id, clientName: clientLabel(client),
        supplierId, supplierName: supplier ? clientLabel(supplier) : (supplierId ? previous?.supplierName || '' : '')
      };
      for (const key of ['code', 'name', 'model', 'buy', 'sell', 'warranty', 'quantity']) delete item[key];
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
    } finally { dialog.inert = false; }
  }

  function renderParts() {
    const filter = byId('partsFilter');
    statusOptions(filter, filter.options.length ? filter.value : '*', true);
    const query = normalize(byId('partsQuery').value);
    const key = byId('partsSort').value;
    const clients = new Map(C.map(c => [c.id, clientLabel(c)]));
    const list = parts().map(order => {
      const items = linesOf(order);
      const total = key => items.some(line => line[key] == null) ? null
        : items.reduce((sum, line) => sum + line[key] * line.quantity, 0);
      return { order, items, ...items[0], client: clients.get(order.clientId) || order.clientName,
        supplier: clients.get(order.supplierId) || order.supplierName || '',
        createdAt: order.createdAt, status: order.status, buy: total('buy'), sell: total('sell') };
    })
      .filter(p => filter.value === '*' || (p.status || '') === filter.value)
      .filter(p => normalize([p.order.workRecordId, p.client, p.supplier, p.order.notes, ...p.items.flatMap(line => [line.code, line.name, line.model])].join(' ')).includes(query))
      .sort((a, b) => {
        if (a[key] == null || b[key] == null) return Number(a[key] == null) - Number(b[key] == null);
        return direction * (['buy', 'sell'].includes(key) ? a[key] - b[key] : compare.compare(a[key], b[key]));
      });
    byId('partsFiles').onclick = () => window.downloadOrderFiles(list.map(p => p.order));
    const body = byId('partsRows');
    body.replaceChildren();
    if (!list.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = 11;
      cell.textContent = parts().length ? 'Δεν βρέθηκαν παραγγελίες με αυτά τα φίλτρα.' : 'Δεν υπάρχουν ακόμη παραγγελίες ανταλλακτικών.';
    }
    const amount = cents => cents == null ? '—' : money.format(cents / 100);
    for (const { order, items, client, supplier } of list) {
      items.forEach((line, index) => {
        const row = body.insertRow();
        for (const value of [line.code, line.name, line.model, line.quantity, amount(line.buy), amount(line.sell)]) {
          row.insertCell().textContent = value || '—';
        }
        if (line.warranty) {
          const badge = document.createElement('span');
          badge.className = 'warrantyBadge';
          badge.textContent = '✓ Εντός εγγύησης';
          row.cells[1].appendChild(badge);
        }
        if (index) return;
        row.className = 'partStart';
        for (const value of [client, supplier, order.status || unset, order.notes, '']) {
          const cell = row.insertCell();
          cell.rowSpan = items.length;
          cell.textContent = value || '—';
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn light';
        button.textContent = 'Επεξεργασία' + (order.attachments?.length ? ' 📎 ' + order.attachments.length : '');
        button.onclick = () => edit(order);
        row.lastElementChild.replaceChildren(button);
      });
    }
  }

  byId('addPartLine').onclick = () => field(addLine(), 'code').focus();
  window.renderParts = renderParts;
  window.openWorkParts = (id, clientId, create) => {
    if (create) edit({ workRecordId: id, clientId });
    else {
      byId('partsQuery').value = id;
      byId('partsFilter').value = '*';
      renderParts();
    }
  };
  window.clearPart = () => { dialog.close(); byId('partForm').reset(); };
  for (const [key, label] of Object.entries(columns)) byId('partsSort').add(new Option(label, key));
  byId('newPart').onclick = () => edit();
  byId('partCancel').onclick = () => window.clearPart();
  dialog.oncancel = event => { event.preventDefault(); if (!dialog.inert) window.clearPart(); };
  byId('partForm').onsubmit = save;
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

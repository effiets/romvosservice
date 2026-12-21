// Build a read-only timeline from the records already in the shared schedule.
function contactHistoryEntries(contact) {
  const entries = [];
  const name = clientKey(contact.name);
  const uniqueName = name && C.filter(c => clientKey(c.name) === name).length === 1;
  const matches = record => record.clientId ? record.clientId === contact.id
    : uniqueName && clientKey(record.client) === name;
  const names = new Map(C.map(c => [c.id, c.name]));
  const seen = new Set();
  const join = values => values.filter(Boolean).join(' · ');
  function add(kind, date, title, status, lines) {
    entries.push({ kind, date, title, status, lines: lines.filter(Boolean) });
  }

  for (const job of J) {
    if (!matches(job)) continue;
    const people = (job.employeeIds || []).map(id => E.find(e => e.id === id)?.name);
    add('visit', job.date, join([job.code, job.type]) || 'Επίσκεψη', job.status,
      [join([job.start, job.end, job.address]), job.task, join(people), job.notes]);
  }

  for (const work of [...D, ...CAND]) {
    const key = work.workRecordId || work.id;
    if (seen.has(key)) continue;
    seen.add(key);
    const direct = matches(work);
    const related = work.service?.related?.some(p => p.id === contact.id);
    if (!direct && !related && !work.service?.visits?.some(v => v.external?.some(p => p.id === contact.id))) continue;
    const placement = work.completedPlacement || plannedWorkBoardPlacement(work);
    for (const visit of work.service?.visits || []) {
      if (!direct && !related && !visit.external?.some(p => p.id === contact.id)) continue;
      add('visit', visit['34Date'], work.title, visit['34Result'] === 'done' ? 'Πραγματοποιήθηκε' : 'Δεν πραγματοποιήθηκε',
        [visit.people, visit['34People'], visit['34Notes'], visit['34Materials'], visit['34Report']]);
    }
    const charge = direct ? plannedWorkCharge(work) : null;
    add('work', placement.date || work.completedAt || work.createdAt, work.type || 'Εργασία',
      work.service?.['53Stage'] || plannedWorkStatus(work), [work.title, work.service?.Notes, placement.key && completedWorkCrewLabel({ placement }),
        work.completedAt && 'Ολοκλήρωση ' + completedWorkTimeLabel(work.completedAt),
        charge !== null && 'Χρέωση ' + eur(charge)]);
  }
  for (const charge of contact.serviceCharges || []) {
    if (charge.workRecordId && seen.has(charge.workRecordId)) continue;
    add('work', charge.workDate || charge.completedAt || charge.updatedAt, charge.type || 'Εργασία',
      charge.status, [charge.title, charge.amount != null && 'Χρέωση ' + eur(charge.amount)]);
  }

  for (const order of ORDERS) {
    if (order.kind !== 'part') continue;
    const customer = order.clientId === contact.id;
    const supplier = order.supplierId === contact.id;
    if (!customer && !supplier) continue;
    const items = order.items?.length ? order.items : [order];
    const other = customer ? names.get(order.supplierId) || order.supplierName : names.get(order.clientId) || order.clientName;
    add('parts', order.createdAt || order.updatedAt, 'Παραγγελία ανταλλακτικών', order.status || 'Χωρίς κατάσταση', [
      customer && supplier ? 'Πελάτης και προμηθευτής' : other && (customer ? 'Προμηθευτής — ' : 'Πελάτης — ') + other,
      ...items.map(item => {
        const cents = customer ? item.sell : item.buy;
        return join([item.code, (item.quantity ?? 1) + ' × ' + (item.name || 'Ανταλλακτικό'), item.model,
          item.warranty && 'Εντός εγγύησης', cents != null && eur(cents / 100) + ' / τεμ.']);
      }), order.notes
    ]);
  }
  const time = value => Date.parse(value?.length === 10 ? value + 'T00:00:00' : value) || 0;
  return entries.sort((a, b) => time(b.date) - time(a.date));
}

(() => {
  const dialog = document.getElementById('contactHistory');
  const filter = document.getElementById('historyKind');
  const search = document.getElementById('historyQuery');
  const list = document.getElementById('historyRows');
  const labels = { work: 'Εργασία', visit: 'Επίσκεψη', parts: 'Ανταλλακτικά' };
  const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  let selectedId;
  function renderHistory() {
    const contact = C.find(c => c.id === selectedId);
    document.getElementById('historyName').textContent = contact?.name || 'Η επαφή δεν είναι διαθέσιμη';
    const query = normalize(search.value);
    const entries = contact ? contactHistoryEntries(contact) : [];
    const rows = entries.filter(row => (!filter.value || filter.value === row.kind)
      && normalize([row.title, row.status, row.date, ...row.lines].join(' ')).includes(query));
    document.getElementById('historyCount').textContent = rows.length + ' από ' + entries.length;
    list.replaceChildren();
    if (!rows.length) list.textContent = entries.length ? 'Δεν βρέθηκαν εγγραφές με αυτά τα φίλτρα.' : 'Δεν υπάρχει ακόμη ιστορικό για αυτή την επαφή.';
    for (const row of rows) {
      const article = document.createElement('article');
      const date = new Date(row.date?.length === 10 ? row.date + 'T12:00:00' : row.date || '');
      const when = Number.isNaN(date.getTime()) ? 'Χωρίς ημερομηνία' : date.toLocaleDateString('el-GR');
      const meta = document.createElement('div');
      meta.textContent = [when, labels[row.kind], row.status].filter(Boolean).join('  ·  ');
      const title = document.createElement('strong');
      title.textContent = row.title;
      article.append(meta, title);
      for (const line of row.lines) {
        const detail = document.createElement('p');
        detail.textContent = line;
        article.appendChild(detail);
      }
      list.appendChild(article);
    }
    list.scrollTop = 0;
  }
  window.openContactHistory = id => {
    selectedId = id;
    search.value = filter.value = '';
    renderHistory();
    dialog.showModal();
  };
  window.refreshContactHistory = () => { if (dialog.open) renderHistory(); };
  filter.onchange = search.oninput = renderHistory;
})();

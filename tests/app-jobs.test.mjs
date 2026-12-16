import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../assets/js/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('saving from a crew cell attaches the new draft to that exact board cell', () => {
  const start = source.indexOf("let draftEditorTargetKey='';");
  const end = source.indexOf('async function deleteDraftJob', start);
  assert(start >= 0 && end > start, 'draft editor implementation was not found');

  const elements = new Map([
    ['draftEditorModal', { classList: { add() {}, remove() {} } }],
    ['draftEditorText', { innerHTML: '', focus() {} }],
    ['draftEditorId', { value: '' }],
    ['draftEditorStatus', { value: '' }],
    ['draftEditorTitle', { textContent: '' }],
  ]);
  const drafts = [];
  const board = {};
  let saves = 0;
  const context = vm.createContext({
    D: drafts,
    B: board, CAND: [], E: [{ id: 'E1', name: 'Νίκος' }],
    $: id => elements.get(id),
    setRichEditor: (element, value) => { element.innerHTML = value?.title || ''; },
    setTimeout() {},
    placeCaretEnd() {},
    sanitizeRichHTML: value => String(value || ''),
    richToPlain: value => String(value || '').trim(),
    alert() {},
    uid: () => 'DRF-NEW',
    boardEntry: key => (board[key] ||= { jobs: [], drafts: [], emps: [], vehs: [] }),
    save: () => { saves++; },
    renderBoard() {},
  });
  vm.runInContext(source.slice(source.indexOf('function plannedWorkStatus'), source.indexOf('function dragStart',source.indexOf('function plannedWorkStatus')))
    + source.slice(source.indexOf('function completedPlannedWorkRecords'), source.indexOf('function completedWorkDateLabel'))
    + source.slice(start, end), context);

  context.addDraftJob('2026-11-06#3');
  elements.get('draftEditorText').innerHTML = 'Έλεγχος ψυκτικού';
  context.saveDraftEditor();

  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].title, 'Έλεγχος ψυκτικού');
  assert.deepEqual(board['2026-11-06#3'].drafts, ['DRF-NEW']);
  assert.equal(saves, 1);
  assert.match(source, /addDraftJob\('\$\{key\}'\)/);
  assert.match(source, /const orphanDrafts=D\.filter/);
  const crew = board['2026-11-06#3'];
  crew.emps.push('E1');
  context.editDraftJob('DRF-NEW');
  elements.get('draftEditorStatus').value = 'Ολοκληρώθηκε';
  context.saveDraftEditor();
  assert.equal(context.activeCrewDrafts(crew).length, 0);
  crew.emps.length = 0;
  const records = context.completedPlannedWorkRecords();
  assert.equal(records.length, 1);
  assert.equal(records[0].placement.date, '2026-11-06');
  assert.equal(context.completedWorkCrewLabel(records[0]), 'Συνεργείο 3 • Νίκος');
  assert.ok(records[0].work.completedAt);
  context.editDraftJob('DRF-NEW');
  elements.get('draftEditorStatus').value = 'Ενεργή';
  context.saveDraftEditor();
  assert.equal(context.activeCrewDrafts(crew).length, 1);
  assert.equal(context.completedPlannedWorkRecords().length, 0);
});

test('job description and notes render visibly and escape user text', () => {
  const start = source.indexOf('function jobDetailsHtml');
  const end = source.indexOf('\n\nfunction setBoardMode', start);
  assert(start >= 0 && end > start, 'job detail renderer was not found');
  const context = vm.createContext({
    esc: value => String(value || '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]),
  });
  vm.runInContext(source.slice(start, end), context);
  const html = context.jobDetailsHtml({
    task: '<b>Έλεγχος</b>',
    notes: 'Καλέστε πριν την επίσκεψη',
  }, 'job-card-detail');

  assert.match(html, /job-card-detail/);
  assert.match(html, /Περιγραφή:/);
  assert.match(html, /&lt;b&gt;Έλεγχος&lt;\/b&gt;/);
  assert.match(html, /Σημειώσεις:/);
  assert.match(html, /Καλέστε πριν την επίσκεψη/);
  assert.match(source, /jobDetailsHtml\(obj,'job-card-detail'\)/);
  assert.match(source, /jobDetailsHtml\(j,'job-list-detail'\)/);
  assert.match(source, /jobDetailsHtml\(j,'job-dashboard-detail'\)/);
});

test('new candidate work selects an active contact and stores the requested work type', () => {
  const helperStart = source.indexOf('function plannedWorkStatus');
  const helperEnd = source.indexOf('function dragStart', helperStart);
  const start = source.indexOf('function nextWorkday');
  const end = source.indexOf('async function deleteCandidateJob', start);
  assert(helperStart >= 0 && helperEnd > helperStart && start >= 0 && end > start, 'candidate editor implementation was not found');

  const element = value => {
    const classes = new Set();
    return { value, innerHTML: '', textContent: '', focusCount: 0,
      focus() { this.focusCount++; },
      classList: {
        add: name => classes.add(name), remove: name => classes.delete(name),
        toggle(name, force) { const on = force === undefined ? !classes.has(name) : !!force; if (on) classes.add(name); else classes.delete(name); return on; },
        contains: name => classes.has(name),
      } };
  };
  const elements = new Map([
    ['candidateEditorModal', element('')],
    ['candidateEditorText', element('')],
    ['candidateEditorId', element('')],
    ['candidateEditorClient', element('')],
    ['candidateEditorClientButton', element('')],
    ['candidateEditorClientLabel', element('')],
    ['candidateEditorClientMeta', element('')],
    ['candidateEditorType', element('Βλάβη')],
    ['candidateEditorDate', element('')],
    ['candidateEditorPriority', element('Κανονική')],
    ['candidateEditorCharge', element('')],
    ['candidateEditorStatus', element('Ενεργή')],
    ['candidateEditorTitle', element('')],
    ['candidateContactPickerModal', element('')],
    ['candidateContactSearch', element('')],
    ['candidateContactPickerList', element('')],
  ]);
  const candidates = [];
  const drafts = [{ id: 'DRF-EXISTING', title: 'Παλιά περιγραφή', richTitle: '',
    clientId: 'CLI-1', client: 'Παλιό όνομα', type: 'Βλάβη', candidateOrigin: true,
    candidateDate: '2026-11-12', candidatePriority: 'Υψηλή' }];
  const alerts = [];
  let saves = 0;
  let uidSequence = 0;
  const contacts = [
    { id: 'CLI-3', name: 'ΜΑΣΟΥΤΗΣ 101 - Θεσσαλονίκη', category: 'Μασούτης', storeNo: '101', city: 'Θεσσαλονίκη', active: true },
    { id: 'CLI-1', name: 'LIDL GR0001 - Σέρρες-Σιδ. Σταθμός', category: 'LIDL', storeNo: 'GR0001', city: 'Σέρρες', regionCode: '310', active: true },
    { id: 'CLI-2', name: 'Ανενεργό κατάστημα', active: 'false' },
  ];
  const context = vm.createContext({
    C: contacts,
    CAND: candidates,
    D: drafts,
    B: {},
    $: id => elements.get(id),
    clientKey: value => String(value || '').trim().toLowerCase(),
    esc: value => String(value || '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]),
    today: () => '2026-11-09',
    setRichEditor: (target, candidate) => { target.innerHTML = candidate?.title || ''; },
    setTimeout: callback => callback(),
    placeCaretEnd: target => target.focus(),
    sanitizeRichHTML: value => String(value || ''),
    richToPlain: value => String(value || '').trim(),
    alert: message => alerts.push(message),
    uid: prefix => `${prefix}-${++uidSequence}`,
    save: () => { saves++; },
    renderBoard() {},
  });
  vm.runInContext(source.slice(helperStart, helperEnd)+'\n'+source.slice(start, end), context);

  context.addCandidateJob();
  assert.equal(elements.get('candidateEditorTitle').textContent, 'Νέα εργασία');
  assert.equal(elements.get('candidateEditorClientButton').focusCount, 1);
  assert.match(elements.get('candidateEditorClientLabel').textContent, /Επαφές εφαρμογής/);
  context.openCandidateContactPicker();
  assert.match(elements.get('candidateContactPickerList').innerHTML, /LIDL GR0001/);
  assert.match(elements.get('candidateContactPickerList').innerHTML, /ΜΑΣΟΥΤΗΣ 101/);
  assert.doesNotMatch(elements.get('candidateContactPickerList').innerHTML, /Ανενεργό κατάστημα/);
  assert(elements.get('candidateContactPickerList').innerHTML.indexOf('LIDL GR0001') < elements.get('candidateContactPickerList').innerHTML.indexOf('ΜΑΣΟΥΤΗΣ 101'));
  elements.get('candidateContactSearch').value = 'gr0001';
  context.renderCandidateContactPicker();
  context.selectCandidateContactAt(0);

  assert.equal(elements.get('candidateEditorClient').value, 'CLI-1');
  assert.equal(elements.get('candidateEditorClientLabel').textContent, 'LIDL GR0001 - Σέρρες-Σιδ. Σταθμός');
  assert.match(elements.get('candidateEditorClientMeta').textContent, /Lidl • GR0001 • Σέρρες • WH 310/);
  elements.get('candidateEditorType').value = 'Συντήρηση';
  elements.get('candidateEditorCharge').value = '125,50';
  elements.get('candidateEditorStatus').value = 'Ολοκληρώθηκε';
  elements.get('candidateEditorText').innerHTML = 'Έλεγχος εγκατάστασης';
  context.saveCandidateEditor();

  assert.equal(saves, 1);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].clientId, 'CLI-1');
  assert.equal(candidates[0].client, 'LIDL GR0001 - Σέρρες-Σιδ. Σταθμός');
  assert.equal(candidates[0].type, 'Συντήρηση');
  assert.equal(candidates[0].title, 'Έλεγχος εγκατάστασης');
  assert.match(candidates[0].workRecordId, /^WRK-/);
  assert.equal(candidates[0].charge, 125.5);
  assert.equal(candidates[0].status, 'Ολοκληρώθηκε');
  assert.ok(candidates[0].completedAt);
  assert.equal(contacts.find(c => c.id === 'CLI-1').serviceCharges.length, 1);
  assert.equal(contacts.find(c => c.id === 'CLI-1').serviceCharges[0].amount, 125.5);

  context.openCandidateEditor('DRF-EXISTING', 'draft');
  assert.equal(elements.get('candidateEditorClient').value, 'CLI-1', 'clientId follows a renamed contact');
  assert.equal(elements.get('candidateEditorTitle').textContent, 'Επεξεργασία εργασίας συνεργείου');
  elements.get('candidateEditorType').value = 'Εγκατάσταση';
  elements.get('candidateEditorCharge').value = '80,50';
  elements.get('candidateEditorStatus').value = 'Ολοκληρώθηκε';
  elements.get('candidateEditorText').innerHTML = 'Νέα περιγραφή συνεργείου';
  context.saveCandidateEditor();
  assert.equal(drafts[0].client, 'LIDL GR0001 - Σέρρες-Σιδ. Σταθμός');
  assert.equal(drafts[0].type, 'Εγκατάσταση');
  assert.equal(drafts[0].title, 'Νέα περιγραφή συνεργείου');
  assert.equal(drafts[0].charge, 80.5);
  assert.ok(drafts[0].workRecordId);
  const draftWorkRecordId = drafts[0].workRecordId;
  const firstCompletedAt = drafts[0].completedAt;
  assert.equal(contacts.find(c => c.id === 'CLI-1').serviceCharges.filter(x => x.workRecordId === draftWorkRecordId).length, 1);

  // Re-saving updates the same audit row; changing customer moves it instead of duplicating it.
  context.openCandidateEditor('DRF-EXISTING', 'draft');
  context.setCandidateEditorContact(contacts.find(c => c.id === 'CLI-3'));
  elements.get('candidateEditorCharge').value = '95';
  context.saveCandidateEditor();
  assert.equal(drafts[0].completedAt, firstCompletedAt);
  assert.equal(contacts.find(c => c.id === 'CLI-1').serviceCharges.some(x => x.workRecordId === draftWorkRecordId), false);
  assert.equal(contacts.find(c => c.id === 'CLI-3').serviceCharges.filter(x => x.workRecordId === draftWorkRecordId).length, 1);
  assert.equal(contacts.find(c => c.id === 'CLI-3').serviceCharges.find(x => x.workRecordId === draftWorkRecordId).amount, 95);
  context.openCandidateEditor('DRF-EXISTING', 'draft');
  context.saveCandidateEditor();
  assert.equal(contacts.find(c => c.id === 'CLI-3').serviceCharges.filter(x => x.workRecordId === draftWorkRecordId).length, 1);

  // Reopening a completed work clears its completion timestamp but keeps its stable identity.
  context.openCandidateEditor('DRF-EXISTING', 'draft');
  elements.get('candidateEditorStatus').value = 'Ενεργή';
  context.saveCandidateEditor();
  assert.equal(drafts[0].workRecordId, draftWorkRecordId);
  assert.equal(drafts[0].status, 'Ενεργή');
  assert.ok(!drafts[0].completedAt);

  context.addCandidateJob();
  elements.get('candidateEditorClient').value = 'CLI-UNKNOWN';
  elements.get('candidateEditorText').innerHTML = 'Δεν πρέπει να αποθηκευτεί';
  context.saveCandidateEditor();
  assert.equal(candidates.length, 1);
  assert.match(alerts.at(-1), /Επαφές/);
  assert.equal(elements.get('candidateContactPickerModal').classList.contains('open'), true);

  assert.match(html, />\+ Νέα<\/button>/);
  assert.match(html, /<input type="hidden" id="candidateEditorClient">/);
  assert.match(html, /id="candidateEditorClientButton"/);
  assert.match(html, /id="candidateContactPickerModal"/);
  assert.doesNotMatch(html, /<select id="candidateEditorClient"|candidateClientNames|list="candidateClientNames"/);
  assert.match(html, /id="candidateEditorType"/);
  assert.match(html, /id="candidateEditorCharge"/);
  assert.match(html, /id="candidateEditorStatus"/);
  for (const type of ['Βλάβη', 'Συντήρηση', 'Εγκατάσταση', 'Άλλο']) {
    assert.match(html, new RegExp(`<option value="${type}">${type}<\\/option>`));
  }
  assert.match(source, /function editDraftJob\(id\).*openCandidateEditor\(id,'draft'\)/);
  assert.match(source, /candidateContactPickerModal[\s\S]*stopImmediatePropagation/);
  assert.equal(source.match(/plannedWorkDailyHtml\(d\)/g)?.length, 2);
});

test('candidate client and work type survive placement on and return from the board', () => {
  const moveStart = source.indexOf('function boardKey');
  const moveEnd = source.indexOf('function removeBoardItem', moveStart);
  assert(moveStart >= 0 && moveEnd > moveStart, 'board move implementation was not found');
  const board = {};
  const moveContext = vm.createContext({
    CAND: [{ id: 'CAN-1', title: 'Έλεγχος', richTitle: '', clientId: 'CLI-1',
      client: 'Πελάτης Α', type: 'Βλάβη', date: '2026-11-12', priority: 'Υψηλή',
      workRecordId: 'WRK-1', charge: 77, status: 'Ενεργή', completedAt: null }],
    C: [{ id: 'CLI-1', name: 'Πελάτης Α' }], D: [], B: board, E: [], V: [], J: [], BOARD_CREW_COUNT: 5,
    uid: () => 'DRF-1', save() {}, renderBoard() {}, render() {}, alert() {},
    empLeaveInfo: () => null,
  });
  vm.runInContext(source.slice(moveStart, moveEnd), moveContext);
  moveContext.moveBoardItem({ kind: 'candidate', id: 'CAN-1' }, '2026-11-12#2');
  assert.equal(moveContext.D[0].clientId, 'CLI-1');
  assert.equal(moveContext.D[0].client, 'Πελάτης Α');
  assert.equal(moveContext.D[0].type, 'Βλάβη');
  assert.equal(moveContext.D[0].workRecordId, 'WRK-1');
  assert.equal(moveContext.D[0].charge, 77);
  assert.equal(moveContext.D[0].status, 'Ενεργή');
  assert.ok(!moveContext.D[0].completedAt);
  assert.deepEqual(Array.from(board['2026-11-12#2'].drafts), ['DRF-1']);

  const returnStart = source.indexOf('function returnDraftToCandidates');
  const returnEnd = source.indexOf('function returnDraftToCandidatesFromMenu', returnStart);
  assert(returnStart >= 0 && returnEnd > returnStart, 'draft return implementation was not found');
  const returnContext = vm.createContext({
    D: [{ ...moveContext.D[0] }], CAND: [], C: [{ id: 'CLI-1', name: 'Πελάτης Α' }],
    uid: () => 'CAN-RETURNED', nextWorkday: () => '2026-11-13', today: () => '2026-11-12',
    completedPlannedWorkLocked: () => false,
    ensureWorkRecordId: work => work.workRecordId,
    plannedWorkCharge: work => work.charge,
    plannedWorkStatus: work => work.status || 'Ενεργή',
    syncPlannedWorkCharge() {},
    removeFromAll() {}, save() {}, renderBoard() {}, render() {},
  });
  vm.runInContext(source.slice(returnStart, returnEnd), returnContext);
  returnContext.returnDraftToCandidates('DRF-1', '2026-11-12#2');
  assert.equal(returnContext.CAND[0].clientId, 'CLI-1');
  assert.equal(returnContext.CAND[0].client, 'Πελάτης Α');
  assert.equal(returnContext.CAND[0].type, 'Βλάβη');
  assert.equal(returnContext.CAND[0].workRecordId, 'WRK-1');
  assert.equal(returnContext.CAND[0].charge, 77);
  assert.equal(returnContext.CAND[0].status, 'Ενεργή');
  assert.ok(!returnContext.CAND[0].completedAt);
});

test('copying a completed planned work creates a separate active work record', () => {
  const start = source.indexOf('function confirmDraftCopyDays');
  const end = source.indexOf("document.addEventListener('keydown'", start);
  assert(start >= 0 && end > start, 'draft copy implementation was not found');

  const original = {
    id: 'DRF-ORIGINAL', title: 'Συντήρηση', clientId: 'CLI-1', client: 'Πελάτης Α',
    workRecordId: 'WRK-ORIGINAL', charge: 60, status: 'Ολοκληρώθηκε', completedAt: '2026-11-11T10:00:00.000Z',
  };
  const drafts = [original];
  const board = {};
  const synced = [];
  const context = vm.createContext({
    D: drafts,
    B: board,
    draftMenuTarget: { id: original.id, key: '2026-11-11#2' },
    document: { querySelectorAll: () => [{ value: '2026-11-18' }] },
    uid: prefix => `${prefix}-COPY`,
    plannedWorkCharge: work => work.charge,
    boardKey: (date, slot) => `${date}#${slot}`,
    boardEntry: key => (board[key] ||= { jobs: [], drafts: [], emps: [], vehs: [] }),
    syncPlannedWorkCharge: work => synced.push(work.workRecordId),
    closeDraftCopyModal() {},
    save() {},
    renderBoard() {},
    alert() {},
  });
  vm.runInContext(source.slice(start, end), context);
  context.confirmDraftCopyDays();

  assert.equal(drafts.length, 2);
  const copy = drafts[1];
  assert.equal(copy.id, 'DRF-COPY');
  assert.equal(copy.workRecordId, 'WRK-COPY');
  assert.equal(copy.charge, 60, 'the estimated charge remains available on the new independent work');
  assert.equal(copy.status, 'Ενεργή');
  assert.ok(!copy.completedAt);
  assert.deepEqual(Array.from(board['2026-11-18#2'].drafts), ['DRF-COPY']);
  assert.deepEqual(synced, ['WRK-COPY']);
  assert.equal(original.workRecordId, 'WRK-ORIGINAL');
  assert.equal(original.status, 'Ολοκληρώθηκε');
});

test('completed planned works have a locked green card and a dedicated audit list', () => {
  assert.match(source, /function plannedWorkCompleted\(/);
  assert.match(source, /completedPlannedWorkLocked\([\s\S]*?Ενεργή/);
  assert.match(source.slice(source.indexOf('function moveBoardItem'), source.indexOf('function removeBoardItem')), /completedPlannedWorkLocked/);
  assert.match(source.slice(source.indexOf('function returnDraftToCandidates'), source.indexOf('function returnDraftToCandidatesFromMenu')), /completedPlannedWorkLocked/);
  assert.match(source.slice(source.indexOf('async function deleteCandidateJob'), source.indexOf("let draftEditorTargetKey", source.indexOf('async function deleteCandidateJob'))), /completedPlannedWorkLocked/);
  assert.match(source.slice(source.indexOf('async function deleteDraftJob'), source.indexOf("let draftMenuTarget", source.indexOf('async function deleteDraftJob'))), /completedPlannedWorkLocked/);
  assert.match(source, /planned-work-completed/);
  assert.match(source, /function openCompletedWorkList\(/);
  assert.match(source, /function renderCompletedWorkList\(/);
  assert.match(html, /id="completedWorkModal"/);
  assert.match(html, /id="completedWorkList"/);
  assert.match(html, /id="completedWorkCount"/);
});

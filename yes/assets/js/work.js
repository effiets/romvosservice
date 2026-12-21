// Form controls and spreadsheet writer adapted from the supplied V69.18 template.
function rv36CrewMarkup(date,slot,entry,checked,mode){let existingEmps=entry.emps||[],existingVehs=entry.vehs||[],historical=mode==='visit';let people=E.filter(e=>historical||e.active!==false||existingEmps.includes(e.id)),vans=V.filter(v=>historical||v.active!==false||existingVehs.includes(v.id));return `<div class="rv36-crew" data-slot="${slot}"><label class="rv36-crew-title"><input type="checkbox" class="rv36-slot" value="${slot}" ${checked?'checked':''} onchange="rv36ToggleCrew(this)"><b>Συνεργείο ${slot}</b><small>${existingEmps.length} τεχν. · ${rvEsc(existingVehs.map(id=>V.find(v=>v.id===id)?.plate||id).join(', ')||'Χωρίς όχημα')}</small></label><div class="rv36-crew-fields" ${checked?'':'hidden'}><div class="rv36-techs">${people.map(e=>`<label><input class="rv36-emp" type="checkbox" value="${rvEsc(e.id)}" ${existingEmps.includes(e.id)?'checked':''} ${!historical&&empOnLeave(e,date)&&!existingEmps.includes(e.id)?'disabled':''}>${rvEsc(e.name)}${!historical&&empOnLeave(e,date)?' (άδεια)':''}</label>`).join('')}</div><label class="rv36-vehicle-label">Όχημα<select class="rv36-veh"><option value="">Χωρίς όχημα</option>${vans.map(v=>`<option value="${rvEsc(v.id)}" ${existingVehs[0]===v.id?'selected':''} ${!historical&&v.outOfService&&existingVehs[0]!==v.id?'disabled':''}>${rvEsc([v.plate,v.model].filter(Boolean).join(' · '))}${v.outOfService?' (ακίνητο)':''}</option>`).join('')}</select></label>${existingVehs.length>1?'<small>Προσοχή: έχουν ήδη οριστεί περισσότερα οχήματα στο συνεργείο. Η αλλαγή σύνθεσης απαιτεί επιβεβαίωση.</small>':''}</div></div>`}
function rv36ToggleCrew(el){el.closest('.rv36-crew').querySelector('.rv36-crew-fields').hidden=!el.checked}
function rv36Selected(root){return [...root.querySelectorAll('.rv36-crew')].filter(n=>n.querySelector('.rv36-slot').checked).map(n=>({slot:Number(n.dataset.slot),emps:[...n.querySelectorAll('.rv36-emp:checked')].map(e=>e.value),vehs:n.querySelector('.rv36-veh').value?[n.querySelector('.rv36-veh').value]:[]}))}
const rv55Defaults=['Νέα εργασία','Προς προγραμματισμό','Ανοιχτή','Προγραμματισμένη','Σε εξέλιξη','Τεχνικά ολοκληρωμένη','Αναμονή ανταλλακτικού','Αναμονή έγκρισης','Εκκρεμεί έκδοση παραστατικού','Ολοκλήρωση','Ακυρωμένη'];

function rvEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

(() => {
  const q = id => document.getElementById(id);
  const el = key => q('rv' + key);
  const value = key => el(key).value.trim();
  const norm = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const dateLabel = date => date ? date.slice(0,10).split('-').reverse().join('/') : '—';
  const stage = work => plannedWorkCompleted(work) ? 'Ολοκλήρωση' : work.service?.['53Stage'] || (CAND.includes(work) ? 'Προς προγραμματισμό' : 'Προγραμματισμένη');
  const inactive = work => ['ολοκληρωση','ακυρωμενη'].includes(norm(stage(work)));
  const form = el('RecordForm'), dialog = el('RecordDialog'), files = serviceFiles.editor('rv36');
  const workKeys = ['Phone','City','Address','6911Assignment','6911Order','6911Jbrq','Category','53Stage','Priority','Submitted','Executed','Notes','Tags','30Billing','30Review','30PendingNotes','41Final'];
  const visitKeys = ['34Date','34Result','34People','34Vehicles','43Arrival','43Departure','34Hours','34Cost','34Notes','34Materials','34Report','34Next'];
  const read = keys => Object.fromEntries(keys.map(k => [k, value(k)]));
  const fill = (keys, data) => keys.forEach(k => { if (data[k] != null) el(k).value = data[k]; });
  const button = (label, action, style = 'light') => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn ' + style; b.textContent = label;
    b.onclick = e => { e.stopPropagation(); action(); };
    return b;
  };
  const entryKeys = work => Object.keys(B).filter(k => B[k].drafts?.includes(work.id)).sort();
  const crewText = c => ['Συνεργείο ' + c.slot, names(c.emps), ...(c.vehs || []).map(veh)].join(' · ');
  const schedule = work => entryKeys(work).map(k => {
    const times=work.service?.times?.[k.slice(0,10)];
    return [dateLabel(k),times && [times.start,times.end].filter(Boolean).join('–'),crewText({...B[k],slot:k.split('#')[1]})].filter(Boolean).join(' · ');
  });
  const records = () => [...D, ...CAND];
  const submitted = w => w.service?.Submitted || w.createdAt?.slice(0,10) || w.date || '';
  const group = w => candidateContactChain(C.find(c => c.id === w.clientId) || {name:w.client});
  const code = w => w.service?.code || w.id;
  let current, linkId, visits, plan, mode, page = 0, filtered = [], visitIndex;
  function choices(select, values) {
    const selected = Array.from(select.selectedOptions, o => o.value);
    const first = select.options[0];
    select.replaceChildren(first);
    for (const v of new Set(values.filter(Boolean))) select.add(new Option(v,v,false,selected.includes(v)));
  }
  function render() {
    const all = records();
    const search = norm(value('Search')), status = value('StatusFilter');
    const count = all.filter(inactive).length;
    el('Health').textContent = all.length + ' εργασίες · ' + (all.length - count) + ' ενεργές · ' + count + ' ανενεργές';
    for (const b of el('697Status').children) {
      const key = b.dataset.workStatus;
      b.setAttribute('aria-pressed',String(status === key));
      b.querySelector('span').textContent = {open:all.length-count,closed:count,all:all.length}[key];
    }
    choices(el('Year'), all.map(w => submitted(w).slice(0,4)).sort().reverse());
    choices(el('TypeFilter'), all.map(w => w.type).sort());
    choices(el('57StageFilter'), [...rv55Defaults,...all.map(stage)]);
    const chain = value('29Group');
    choices(el('29Site'), all.filter(w => !chain || group(w) === chain).map(w => w.client).sort());
    el('29Site').hidden = !chain;
    const stages = Array.from(el('57StageFilter').selectedOptions, o => o.value).filter(Boolean);
    filtered = all.filter(w => (status === 'all' || inactive(w) === (status === 'closed'))
      && (!chain || group(w) === chain) && (!value('29Site') || value('29Site') === w.client)
      && submitted(w).startsWith(value('Year')) && (!value('TypeFilter') || value('TypeFilter') === w.type)
      && (!stages.length || stages.includes(stage(w)))
      && norm([code(w),w.title,w.client,w.type,...Object.values(w.service || {}).filter(v => typeof v === 'string')].join(' ')).includes(search))
      .sort((a,b) => submitted(b).localeCompare(submitted(a)) || String(b.createdAt).localeCompare(String(a.createdAt)));
    const pages = Math.max(1,Math.ceil(filtered.length/30));
    page = Math.max(0,Math.min(page,pages-1));
    el('PageLabel').textContent = (page + 1) + ' / ' + pages;
    el('ResultCount').textContent = filtered.length + ' αποτελέσματα';
    const body = el('Rows');
    body.replaceChildren();
    for (const w of filtered.slice(page*30,page*30+30)) {
      const row = body.insertRow(), d = w.service || {};
      row.onclick = () => open(w);
      const cell = (main, sub) => {
        const td = row.insertCell();
        td.textContent = main || '—';
        if (sub) { const small = document.createElement('small'); small.textContent = sub; td.append(small); }
        return td;
      };
      cell(code(w), dateLabel(submitted(w)));
      cell(w.client, [d.City,d.Address].filter(Boolean).join(' · '));
      cell(w.title,[w.type,d['6911Assignment'],d['6911Order'],d['6911Jbrq'],d.attachments?.length && '📎 '+d.attachments.length].filter(Boolean).join(' · '));
      const badge = document.createElement('span');
      badge.className = 'rv-state ' + (inactive(w) ? 'closed' : stage(w).includes('Αναμονή') ? 'wait' : 'scheduled');
      badge.textContent = stage(w); row.insertCell().append(badge);
      cell(schedule(w).join(' / ') || (CAND.includes(w) ? 'Υποψήφια' : 'Χωρίς ανάθεση'), (d.visits || []).length + ' επισκέψεις');
      const actions = row.insertCell();
      actions.append(button('Άνοιγμα',()=>open(w),'primary'));
      if (!inactive(w)) actions.append(button('Συνεργεία',()=>{open(w); assign();}),button('Επίσκεψη',()=>{open(w); visit();}));
    }
    if (!filtered.length) { const cell = body.insertRow().insertCell(); cell.colSpan=6; cell.textContent='Δεν βρέθηκαν εργασίες.'; }
  }
  window.renderServiceWorks = render;
  window.rv29Kpi = key => { el('StatusFilter').value=key; page=0; render(); };
  window.rvPage = n => { page+=n; render(); };
  window.rvResetFilters = () => {
    for (const k of ['Search','Year','29Group','29Site','TypeFilter','57StageFilter']) el(k).value='';
    rv29Kpi('open');
  };
  el('57StageFilter').size=2;
  el('TypeFilter').hidden=true;
  el('698More').onclick = () => {
    el('TypeFilter').hidden=!el('TypeFilter').hidden;
    el('698More').setAttribute('aria-expanded',String(!el('TypeFilter').hidden));
  };
  for (const k of ['Search','Year','29Group','29Site','TypeFilter','57StageFilter']) el(k).oninput=()=>{
    if(k==='29Group')el('29Site').value='';
    page=0;render();
  };
  document.querySelector('[data-tab="rvService"]').addEventListener('click',render);
  function fold(label, nodes) {
    const details=document.createElement('details'), summary=document.createElement('summary'), inner=document.createElement('div');
    details.className='rv-full rv-fold';summary.textContent=label;
    nodes[0].before(details); inner.append(...nodes); details.append(summary,inner);
  }
  const field = key => el(key).closest('.rv-field');
  dialog.querySelector('.rv-dialog-head').append(el('62StageField'));
  field('Title').classList.add('rv-full');
  field('Customer').classList.add('rv-full');
  fold('Στοιχεία επικοινωνίας / διεύθυνση',['Phone','City','Address'].map(field));
  fold('Πρόσθετα στοιχεία εργασίας',['Priority','Submitted','Executed','Tags'].map(field));
  fold('Λοιπές εκκρεμότητες',[el('30Workflow')]);
  fold('Ιστορικό αλλαγών',[el('History')]);
  fold('Τεχνικοί / οχήματα εκτός λίστας',['34People','34Vehicles'].map(field));
  fold('Υλικά, δελτίο, εργατοώρες και κόστος',['34Materials','34Report','34Hours','34Cost'].map(field));
  function options(target, values) {
    target.replaceChildren(...Array.from(new Set(values.filter(Boolean)), v=>new Option(v,v)));
  }
  function contact() {
    const text=norm(value('Customer'));
    const matches=C.filter(c=>norm(c.name)===text);
    return matches.find(c=>c.id===current?.clientId) || (matches.length===1 ? matches[0] : null);
  }
  function customerChanged(populate) {
    const c=contact();
    el('ContactInfo').textContent=c ? candidateContactMeta(c) : '';
    const mas=candidateContactChain(c || {name:value('Customer')})==='masoutis';
    el('6911AssignField').hidden=mas;
    el('6911OrderField').hidden=el('6911JbrqField').hidden=!mas;
    if(populate)fill(['Phone','City','Address'],{Phone:c?.phone||'',City:c?.city||'',Address:c?.address||''});
  }
  el('Customer').oninput=()=>customerChanged(true);
  window.rvShowCustomerHistory=()=>contact()?openContactHistory(contact().id):alert('Επίλεξε καταχωρισμένη επαφή.');
  function open(w) {
    current=w;
    const d=w?.service || {};
    linkId=w?.workRecordId || uid('WRK');
    visits=structuredClone(d.visits || []);
    plan=null; mode=w && CAND.includes(w)?'queue':w?'draft':'unassigned';
    form.reset();
    form.querySelectorAll('details').forEach(n=>n.open=false);
    el('RecordTitle').textContent=w?'Επεξεργασία εργασίας':'Νέα εργασία';
    el('RecordCode').textContent=w?code(w):'ROMVOS • ΕΝΙΑΙΟ SERVICE';
    options(el('ContactsList'),candidateContacts().filter(c=>inferContactRoles(c).includes('Πελάτης')).map(c=>c.name));
    options(el('Categories'),['Βλάβη','Συντήρηση','Εγκατάσταση','Άλλο',...records().map(r=>r.type)]);
    options(el('53StageOptions'),[...rv55Defaults,...records().map(stage)]);
    el('Customer').value=C.find(c=>c.id===w?.clientId)?.name || w?.client || '';
    customerChanged(true);
    el('Title').value=w?.title || '';
    el('Charge').value=w?.charge ?? '';
    fill(workKeys,{...d,Category:w?.type || '',Priority:w?.priority || w?.candidatePriority || d.Priority || 'Κανονική',
      Submitted:w?submitted(w)||today():today(),'53Stage':w?stage(w):rv55Defaults[0]});
    related=peopleEditor(el('Relations'),d.related||[],false,[...candidateContacts(),...E]);
    files.reset(d.attachments);
    el('OriginalRows').textContent=d.original || [w?.client,w?.title].filter(Boolean).join(' — ') || 'Νέα καταχώριση';
    el('History').replaceChildren();
    for(const text of d.history || []) {const div=document.createElement('div');div.textContent=text;el('History').append(div);}
    const linked=ORDERS.filter(o=>o.kind==='part'&&o.workRecordId===linkId);
    el('LinkedSparesLabel').textContent='Συνδεδεμένα ανταλλακτικά ('+linked.length+')';
    el('LinkedSparesList').textContent=linked.map(o=>(o.items||[o]).map(i=>i.name).join(', ')+' · '+o.status).join(' / ');
    summary();
    dialog.showModal();dialog.scrollTop=0;
  }
  window.rvOpenRecord=open;
  window.rvCloseRecord=()=>{if(!dialog.inert)dialog.close();};
  dialog.oncancel=e=>{if(dialog.inert)e.preventDefault();};
  function summary() {
    const area=el('AssignmentSummary');
    area.replaceChildren(button('＋ Καταγραφή επίσκεψης',()=>visit(),'primary'));
    const line=text=>{const div=document.createElement('div');div.textContent=text;area.append(div);return div;};
    const assigned=plan?plan.crews.map(c=>dateLabel(plan.date)+' · '+crewText(c)):current?schedule(current):[];
    if(mode!=='queue')assigned.forEach(line);
    visits.forEach((v,i)=>{
      const div=line([dateLabel(v['34Date']),v['34Result']==='done'?'Πραγματοποιήθηκε':'Δεν πραγματοποιήθηκε',
        v.people,v['34Notes']].filter(Boolean).join(' · ')+' ');
      div.append(button('Επεξεργασία',()=>visit(i)));
    });
  }
  function draw(target,date,chosen,historical) {
    const existing=current?entryKeys(current):[];
    const slots=chosen?.length?chosen.map(c=>c.slot):existing.filter(k=>k.startsWith(date+'#')).map(k=>Number(k.split('#')[1]));
    if(!slots.length && !chosen)slots.push(1);
    target.innerHTML=Array.from({length:BOARD_CREW_COUNT},(_,i)=>{
      const slot=i+1, entry=chosen?.find(c=>c.slot===slot)||B[boardKey(date,slot)]||{};
      return rv36CrewMarkup(date,slot,entry,slots.includes(slot),historical?'visit':'plan');
    }).join('');
  }
  function another(target) {
    const checkbox=target.querySelector('.rv36-slot:not(:checked)');
    if(checkbox)checkbox.click();else alert('Έχουν επιλεγεί όλα τα συνεργεία.');
  }
  window.rv51Group=()=>another(el('MultiChoices'));
  q('visitGroup').onclick=()=>another(el('36VisitCrews'));
  window.rvMultiDraw=()=>draw(el('MultiChoices'),value('MultiDate'),null,false);
  let days, dayIndex;
  function captureDay(){
    days[dayIndex]={date:value('MultiDate'),start:value('65Start'),end:value('65End'),crews:rv36Selected(el('MultiChoices'))};
  }
  function loadDay(i){
    dayIndex=i;
    const day=days[i];
    el('PlanPick').replaceChildren(...days.map((d,n)=>new Option('Ημέρα '+(n+1)+' · '+dateLabel(d.date),n)));
    el('PlanPick').selectedIndex=i;
    el('MultiDate').value=day.date;
    el('65Start').value=day.start||'';
    el('65End').value=day.end||'';
    draw(el('MultiChoices'),day.date,day.crews,false);
  }
  function assign() {
    el('MultiTitle').textContent=[value('Customer'),value('Title')].join(' — ');
    const keys=current?entryKeys(current):[];
    days=Array.from(new Set(keys.map(k=>k.slice(0,10))),date=>({date,...current.service?.times?.[date],
      crews:keys.filter(k=>k.startsWith(date+'#')).map(k=>({...B[k],slot:Number(k.split('#')[1])}))}));
    if(!days.length)days.push({date:current?.date || boardSelectedDate || today()});
    loadDay(0);
    el('MultiDialog').showModal();
  }
  el('PlanPick').onchange=e=>{const index=e.target.selectedIndex;captureDay();loadDay(index);};
  el('PlanAdd').onclick=()=>{captureDay();days.push({date:addDays(days.at(-1).date||today(),1)});loadDay(days.length-1);};
  el('PlanRemove').onclick=()=>{
    if(days.length===1)return alert('Για αφαίρεση της τελευταίας ημέρας επίλεξε «Στις υποψήφιες εργασίες».');
    days.splice(dayIndex,1);loadDay(0);
  };
  window.rvSaveAndAssign=()=>{if(form.reportValidity())assign();};
  function checkCrews(date, crews, historical) {
    const seen=new Set();
    for(const c of crews) {
      for(const id of [...c.emps,...c.vehs]) {
        if(seen.has(id))throw Error('Το ίδιο άτομο ή όχημα δεν μπορεί να επιλεγεί σε δύο συνεργεία.');
        seen.add(id);
      }
      if(!historical) {
        for(const id of c.emps) {
          const emp=E.find(e=>e.id===id);
          if(!emp||empOnLeave(emp,date))throw Error('Υπάρχει τεχνικός σε άδεια ή εκτός λίστας.');
        }
        if(c.vehs.some(id=>V.find(v=>v.id===id)?.outOfService))throw Error('Το όχημα είναι ακινητοποιημένο.');
        for(const [key,entry] of Object.entries(B)) {
          if(!key.startsWith(date+'#') || crews.some(x=>boardKey(date,x.slot)===key))continue;
          if(c.emps.some(id=>entry.emps.includes(id))||c.vehs.some(id=>entry.vehs.includes(id)))throw Error('Τεχνικός ή όχημα χρησιμοποιείται ήδη στο συνεργείο '+key.split('#')[1]+'.');
        }
      }
    }
  }
  window.rvApplyMulti=()=>{
    captureDay();
    if(new Set(days.map(d=>d.date)).size!==days.length)return alert('Για την ίδια ημερομηνία πρόσθεσε συνεργείο αντί για δεύτερη ημέρα.');
    let changed=false;
    for(const {date,crews,start,end} of days){
      if(!date||!crews.length)return alert('Επίλεξε ημερομηνία και συνεργείο για κάθε ημέρα.');
      if(start&&end&&start>=end)return alert('Η λήξη πρέπει να είναι μετά την έναρξη.');
      try{checkCrews(date,crews,false);}catch(e){return alert(e.message);}
      changed ||= crews.some(c=>{
        const old=B[boardKey(date,c.slot)];
        return old && (old.emps.some(id=>!c.emps.includes(id))||old.vehs.some(id=>!c.vehs.includes(id)));
      });
    }
    if(changed&&!confirm('Η αλλαγή της σύνθεσης θα ισχύσει για όλες τις εργασίες των επιλεγμένων συνεργείων εκείνης της ημέρας. Συνέχεια;'))return;
    plan=days[0];mode='draft';el('53Stage').value='Προγραμματισμένη';
    el('MultiDialog').close();summary();form.requestSubmit();
  };
  function duration() {
    const start=value('43Arrival'),end=value('43Departure');
    const diff=start&&end?mins(end)-mins(start)+(el('43Overnight').checked?1440:0):null;
    el('43Duration').textContent=diff===null?'':diff<0?'Έλεγξε τις ώρες':Math.floor(diff/60)+' ώρες '+diff%60+' λεπτά';
    return diff;
  }
  for(const key of ['43Arrival','43Departure','43Overnight'])el(key).oninput=duration;
  function peopleEditor(target, entries, timed, choices) {
    target.replaceChildren();
    const picker=document.createElement('select');
    picker.add(new Option('＋ Επιλογή προσώπου',''));
    for(const person of choices)picker.add(new Option(person.name,person.id));
    if(choices.length)target.append(picker);
    const rows=[];
    function append(person){
      if(rows.some(r=>r.person.id===person.id))return;
      const row=document.createElement('div');
      row.className='rv-person';
      const data={person,row};
      row.append(document.createTextNode(person.name));
      if(timed)for(const [key,label] of [['arrival','Άφιξη'],['departure','Αποχώρηση'],['overnight','Επόμενη ημέρα']]){
        const field=document.createElement('label');
        const input=document.createElement('input');
        input.type=key==='overnight'?'checkbox':'time';
        if(key==='overnight')input.checked=!!person[key];else input.value=person[key]||'';
        field.append(label,input);row.append(field);data[key]=input;
      }
      if(choices.length)row.append(button('Αφαίρεση',()=>{rows.splice(rows.indexOf(data),1);row.remove();}));
      rows.push(data);target.append(row);
    }
    entries.forEach(append);
    picker.onchange=()=>{const p=choices.find(c=>c.id===picker.value);if(p)append({id:p.id,name:p.name});picker.value='';};
    return ()=>rows.map(r=>timed?{...r.person,arrival:r.arrival.value,departure:r.departure.value,overnight:r.overnight.checked}:r.person);
  }
  let related, external, individual;
  function technicianHours(previous){
    const people=rv36Selected(el('36VisitCrews')).flatMap(c=>c.emps).map(id=>previous.find(p=>p.id===id)||{id,name:E.find(e=>e.id===id)?.name||id});
    individual=peopleEditor(el('Individual'),people,true,[]);
    if(!people.length)el('Individual').textContent='Επίλεξε τεχνικούς από τα συνεργεία.';
  }
  el('36VisitCrews').onchange=()=>technicianHours(individual());
  function visit(index=-1) {
    visitIndex=index;
    const v=visits[index] || {};
    el('34VisitForm').reset();
    fill(visitKeys,{'34Date':plan?.date || today(),...v});
    el('43Overnight').checked=!!v.overnight;
    draw(el('36VisitCrews'),value('34Date'),v.crews||plan?.crews,true);
    technicianHours(v.individual||[]);
    external=peopleEditor(el('External'),v.external||[],true,candidateContacts());
    duration();el('34VisitDialog').showModal();
  }
  el('34Date').onchange=()=>{draw(el('36VisitCrews'),value('34Date'),null,true);technicianHours([]);};
  el('34VisitForm').onsubmit=e=>{
    e.preventDefault();
    const crews=rv36Selected(el('36VisitCrews'));
    if(duration()<0)return alert('Η αποχώρηση προηγείται της άφιξης.');
    try{checkCrews(value('34Date'),crews,true);}catch(error){return alert(error.message);}
    const v={...read(visitKeys),crews,individual:individual(),external:external(),overnight:el('43Overnight').checked,people:crews.map(crewText).join(' / ')};
    if(visitIndex<0)visits.push(v);else visits[visitIndex]=v;
    const next=value('34Next');
    const stages={queue:'Προς προγραμματισμό',planned:'Προγραμματισμένη',parts:'Αναμονή ανταλλακτικού',approval:'Αναμονή έγκρισης',hold:'Σε εξέλιξη',done:'Τεχνικά ολοκληρωμένη'};
    if(stages[next])el('53Stage').value=stages[next];
    if(next==='queue'){mode='queue';plan=null;}
    el('34VisitDialog').close();summary();
    if(form.checkValidity())form.requestSubmit();
    else alert('Συμπλήρωσε πελάτη και τίτλο και αποθήκευσε την εργασία μαζί με την επίσκεψη.');
  };
  async function persist(after) {
    if(dialog.inert || !form.reportValidity())return;
    if(!value('Customer')||!value('Title'))return alert('Συμπλήρωσε πελάτη και τίτλο εργασίας.');
    if(window.romvosServiceBeforeWrite && !window.romvosServiceBeforeWrite())return alert('Δεν επιτρέπεται η αποθήκευση αυτή τη στιγμή.');
    const c=contact();
    const now=new Date().toISOString();
    const data=read(workKeys);
    const charge=parsePlannedWorkCharge(value('Charge'));
    if(Number.isNaN(charge))return alert('Συμπλήρωσε έγκυρη χρέωση.');
    if(mode==='queue' && plan)plan=null;
    const done=norm(data['53Stage'])==='ολοκληρωση',cancelled=norm(data['53Stage'])==='ακυρωμενη';
    if(done&&!data.Executed)data.Executed=today();
    if(!data['53Stage'])data['53Stage']='Νέα εργασία';
    if(cancelled)data['53Stage']='Ακυρωμένη';
    if(done)data['53Stage']='Ολοκλήρωση';
    const old=current?.service;
    const service={...data,visits,related:related(),cancelled,code:old?.code||current?.id||linkId,
      original:old?.original||[current?.client||value('Customer'),current?.title||value('Title'),data.Notes].filter(Boolean).join(' — '),
      history:[new Date().toLocaleString('el-GR')+' · '+data['53Stage']+' · '+value('Title'),...(old?.history||[])]};
    const work={...current,charge,id:current?.id||uid(mode==='queue'?'CAN':'DRF'),workRecordId:linkId,service,
      title:value('Title'),client:value('Customer'),clientId:c?.id||'',type:data.Category,
      status:done?'Ολοκληρώθηκε':'Ενεργή',updatedAt:now,createdAt:current?.createdAt||now,
      candidatePriority:data.Priority,priority:data.Priority};
    if(current?.clientId&&!c&&current.client===work.client)work.clientId=current.clientId;
    if(!done && plannedWorkCompleted(current))service.Executed='';
    if(current?.title!==work.title)work.richTitle=rvEsc(work.title);
    if(mode==='queue')work.date=work.date||work.candidateDate||nextWorkday(today());
    let snapshot;
    try {
      dialog.inert=true;
      service.attachments=await files.upload();
      if(window.romvosServiceBeforeWrite && !window.romvosServiceBeforeWrite())throw Error('Η βάση δεν είναι έτοιμη. Δοκίμασε ξανά.');
      if(current&&!records().includes(current))throw Error('Η εγγραφή άλλαξε. Άνοιξε ξανά την εργασία.');
      if(plan){
        for(const day of days)checkCrews(day.date,day.crews,false);
        service.times=Object.fromEntries(days.map(day=>[day.date,{start:day.start,end:day.end}]));
      } else if(mode!=='queue' && old?.times)service.times=old.times;
      snapshot=structuredClone({D,CAND,B,C});
      D=D.filter(x=>x!==current);CAND=CAND.filter(x=>x!==current);
      if(mode==='queue'||plan)removeFromAll('draft',work.id);
      if(plan)for(const day of days)for(const crew of day.crews) {
        const entry=boardEntry(boardKey(day.date,crew.slot));
        entry.emps=crew.emps;entry.vehs=crew.vehs;
        entry.drafts.push(work.id);
      }
      (mode==='queue'?CAND:D).push(work);
      recordCrewCompletion(work,now);
      if(done)work.completedAt=current?.completedAt||now;
      syncPlannedWorkCharge(work,current?.clientId);
      for(const module of [D,CAND,B,C])if(new Blob([JSON.stringify(module)]).size>900000)throw Error('Η ενότητα υπερβαίνει το διαθέσιμο όριο της κοινής βάσης.');
      save();
    } catch(error) {
      if(snapshot){
        ({D,CAND,B,C}=snapshot);current=records().find(w=>w.id===current?.id);
      }
      alert('Δεν αποθηκεύτηκε η εργασία. '+error.message);
      return;
    } finally {dialog.inert=false;}
    dialog.close();
    if(plan){boardSelectedDate=plan.date;boardStart=fmtDate(mondayOf(new Date(plan.date+'T12:00:00')));}
    renderBoard();render();
    if(after)after(work);
  }
  form.onsubmit=e=>{e.preventDefault();persist();};
  window.rvSaveAndQueue=()=>{
    if(!form.reportValidity())return;
    if(current&&entryKeys(current).length&&!confirm('Να μεταφερθεί η εργασία από τον πίνακα στις υποψήφιες;'))return;
    mode='queue';plan=null;el('53Stage').value='Προς προγραμματισμό';persist();
  };
  window.rv39CloseWork=()=>{
    if(!form.reportValidity())return;
    el('53Stage').value='Ολοκλήρωση';persist();
  };
  function parts(create) {
    if(!create && current){
      if(!confirm('Άνοιγμα των συνδεδεμένων ανταλλακτικών χωρίς αποθήκευση των αλλαγών της φόρμας;'))return;
      dialog.close();
      document.querySelector('[data-tab="parts"]').click();
      openWorkParts(linkId,current.clientId,false);
      return;
    }
    if(create&&!contact())return alert('Επίλεξε πελάτη από τις Επαφές για τη σύνδεση ανταλλακτικών.');
    persist(work=>{
      document.querySelector('[data-tab="parts"]').click();
      openWorkParts(linkId,work.clientId,create);
    });
  }
  window.rvFindSpares=()=>parts(false);
  window.rvNewSpare=()=>parts(true);
  const S=x=>String(x??'');
  const head=['Κωδικός','Πελάτης','Υποβολή','Εργασία','Στάδιο','Υποκατηγορία','Ανάθεση','Εντολή','JBRQ','Διεύθυνση','Πόλη','Τηλέφωνο','Προτεραιότητα','Ολοκλήρωση','Χρέωση','Περιγραφή','Συνεργεία','Επισκέψεις','Αποτέλεσμα','Αρχεία'];
const enc=new TextEncoder(),U=x=>typeof x==='string'?enc.encode(x):x;function crc(a){let c=-1;for(let x of a){c^=x;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^-1)>>>0}
function zip(entries){let chunks=[],central=[],off=0,cs=0;for(let [name,bytes] of entries){let n=U(name),d=U(bytes),c=crc(d),h=new Uint8Array(30+n.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,c,true);v.setUint32(18,d.length,true);v.setUint32(22,d.length,true);v.setUint16(26,n.length,true);h.set(n,30);let z=new Uint8Array(46+n.length),w=new DataView(z.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,c,true);w.setUint32(20,d.length,true);w.setUint32(24,d.length,true);w.setUint16(28,n.length,true);w.setUint32(42,off,true);z.set(n,46);chunks.push(h,d);central.push(z);off+=h.length+d.length;cs+=z.length}let end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,cs,true);v.setUint32(16,off,true);return new Blob([...chunks,...central,end],{type:'application/zip'})}
const xml=x=>S(x).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');const col=i=>{let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s};
function xlsx(rows){let vals=[head,...rows.map(x=>x.cells)],ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pr='http://schemas.openxmlformats.org/package/2006/relationships',ct='http://schemas.openxmlformats.org/package/2006/content-types';let sheet=`<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${head.map((_,i)=>`<col min="${i+1}" max="${i+1}" width="${[15,30,17,35,38,22,22,20,45,24,24,42,15,15,12,65,65,45,22,22][i]}" customWidth="1"/>`).join('')}</cols><sheetData>${vals.map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>typeof v==='number'?`<c r="${col(j)}${i+1}" s="2"><v>${v}</v></c>`:`<c r="${col(j)}${i+1}" t="inlineStr" s="${i===0?1:2}"><is><t xml:space="preserve">${xml(S(v).slice(0,32767))}</t></is></c>`).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:T${vals.length}"/></worksheet>`;let styles=`<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF25486A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;return zip([['[Content_Types].xml',`<Types xmlns="${ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],['_rels/.rels',`<Relationships xmlns="${pr}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],['xl/workbook.xml',`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Εργασίες" sheetId="1" r:id="rId1"/></sheets></workbook>`],['xl/_rels/workbook.xml.rels',`<Relationships xmlns="${pr}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],['xl/worksheets/sheet1.xml',sheet],['xl/styles.xml',styles]])}
  function safeFileName(file) {
    return file.id+'-'+file.name.replace(/[^\p{L}\p{N}_. -]/gu,'_');
  }
  async function addFiles(entries, files) {
    let size=0;
    for(const [folder,file] of files){
      size+=file.size;
      if(size>150*1024*1024)throw Error('Επίλεξε λιγότερες εγγραφές για εξαγωγή έως 150 MB.');
      entries.push([folder+'/'+safeFileName(file),new Uint8Array(await (await serviceFiles.load(file)).arrayBuffer())]);
    }
  }
  window.downloadOrderFiles=async orders=>{
    try {
      const entries=[];
      await addFiles(entries,orders.flatMap(o=>(o.attachments||[]).map(f=>[o.id,f])));
      if(!entries.length)return alert('Δεν υπάρχουν συνημμένα σε αυτές τις παραγγελίες.');
      serviceFiles.download(zip(entries),'Ανταλλακτικά.zip');
    }catch(error){alert(error.message);}
  };
  el('694Export').onchange=async e=>{
    const action=e.target.value;
    e.target.value='';
    if(!action)return;
    const selected=filtered.slice();
    const rows=selected.map(w=>{
      const d=w.service||{};
      return {cells:[code(w),w.client,submitted(w),w.title,stage(w),w.type,d['6911Assignment'],d['6911Order'],d['6911Jbrq'],d.Address,d.City,d.Phone,d.Priority,d.Executed,plannedWorkCharge(w)??'',d.Notes,schedule(w).join('\n'),(d.visits||[]).map(v=>[v['34Date'],v.people,v['34Notes']].join(' ')).join('\n'),d['41Final'],(d.attachments||[]).map(a=>a.name).join(', ')]};
    });
    try {
      if(action==='report'){
        const report=window.open('','_blank');
        if(!report)throw Error('Επίτρεψε το άνοιγμα της εκτύπωσης.');
        report.document.body.innerHTML='<h1>Αναλυτική κατάσταση εργασιών</h1>'+rows.map(r=>'<article style="break-inside:avoid;border-top:1px solid #bbb;padding:12px">'+r.cells.map((v,i)=>v!=null&&v!==''?'<div><b>'+rvEsc(head[i])+'</b> '+rvEsc(v)+'</div>':'').join('')+'</article>').join('');
        report.print();return;
      }
      const sheet=xlsx(rows);
      if(action==='list')return serviceFiles.download(sheet,'Εργασίες.xlsx');
      const entries=[['Εργασίες.xlsx',new Uint8Array(await sheet.arrayBuffer())]];
      await addFiles(entries,selected.flatMap(w=>(w.service?.attachments||[]).map(f=>[w.workRecordId||w.id,f])));
      serviceFiles.download(zip(entries),'Εργασίες.zip');
    }catch(error){alert(error.message);}
  };
  render();
})();

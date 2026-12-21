// The shared schedule carries only file references. Never put bytes into module payloads.
const serviceFiles = (() => {
  const MB = 1024 * 1024;
  const chunkSize = 768 * 1024;
  const api = () => {
    if (!window.romvosFileStore) throw Error('Δεν υπάρχει σύνδεση με την κοινή βάση αρχείων.');
    return window.romvosFileStore;
  };
  function download(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  async function load(file) {
    const chunks = [];
    if (!Number.isInteger(file.count) || file.count < 1 || file.count > 20) throw Error('Μη έγκυρο αρχείο.');
    for (let i = 0; i < file.count; i++) chunks.push(await api().read(file.id, i));
    const blob = new Blob(chunks);
    if (blob.size !== file.size) throw Error('Το αρχείο δεν είναι πλήρες.');
    return blob;
  }
  function editor(prefix) {
    const el = key => document.getElementById(prefix + 'File' + key);
    const input = el('Input'), status = el('Status'), rows = el('Rows');
    const panel = input.closest('details');
    let files = [];
    function render() {
      rows.replaceChildren();
      el('Label').textContent = 'Συνημμένα αρχεία (' + files.length + ')';
      files.forEach(file => {
        const row = document.createElement('div');
        const get = document.createElement('button'), remove = document.createElement('button');
        row.className = 'fileEntry';
        get.type = remove.type = 'button';
        get.className = remove.className = 'btn light';
        get.textContent = '↓ ' + file.name + ' · ' + (file.size / MB).toFixed(2) + ' MB';
        get.onclick = async () => {
          try { download(file.pending || await load(file), file.name); }
          catch (error) { status.textContent = 'Αποτυχία λήψης. ' + error.message; }
        };
        remove.textContent = 'Αποσύνδεση';
        remove.title = 'Το αρχείο αφαιρείται από την εγγραφή και παραμένει στη βάση για παλιότερα αντίγραφα ασφαλείας.';
        remove.onclick = () => { files = files.filter(f => f !== file); render(); };
        row.append(get, remove);
        rows.append(row);
      });
    }
    input.onchange = () => {
      const incoming = Array.from(input.files);
      input.value = '';
      if (incoming.some(f => !f.size || f.size > 15 * MB)) {
        status.textContent = 'Επίλεξε μη κενά αρχεία έως 15 MB το καθένα.';
        return;
      }
      if ([...files, ...incoming].reduce((n, f) => n + f.size, 0) > 50 * MB) {
        status.textContent = 'Τα αρχεία υπερβαίνουν τα 50 MB συνολικά.';
        return;
      }
      for (const f of incoming) files.push({ id: crypto.randomUUID(), name: f.name, size: f.size,
        count: Math.ceil(f.size / chunkSize), pending: f });
      status.textContent = 'Τα νέα αρχεία θα ανέβουν με την αποθήκευση.';
      render();
    };
    return {
      reset(existing = []) {
        files = existing.map(f => ({ ...f }));
        status.textContent = input.value = '';
        panel.open = false;
        render();
      },
      async upload() {
        for (const file of files) {
          if (!file.pending) continue;
          for (let i = file.uploaded || 0; i < file.count; i++) {
            status.textContent = file.name + ' · ' + (i + 1) + '/' + file.count;
            const bytes = await file.pending.slice(i * chunkSize, (i + 1) * chunkSize).arrayBuffer();
            await api().write(file.id, i, new Uint8Array(bytes));
            file.uploaded = i + 1;
          }
          delete file.pending;
          delete file.uploaded;
        }
        status.textContent = '';
        return files.map(f => ({ ...f }));
      }
    };
  }
  return { editor, download, load };
})();

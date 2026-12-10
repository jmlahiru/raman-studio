(() => {
  'use strict';
  const themeKey = 'raman-studio-theme';
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const platform = root.dataset.platform === 'Linux' ? 'Linux' : 'Windows';
  const choice = document.getElementById('libraryChoice');
  const referenceSettings = {baseline:true,lambda:100000,p:.01,sg:7,norm:'vector',mode:'manual',prom:1,noise:4,minWidth:0,distance:0};
  let database;

  function openDatabase() {
    if (!database) database = new Promise((resolve, reject) => {
      const opening = indexedDB.open('raman-studio-reference-libraries', 1);
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore('libraries', {keyPath:'id'});
        opening.result.createObjectStore('spectra', {keyPath:'id'});
      };
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    }).catch(error => { database = undefined; throw error; });
    return database;
  }

  async function read(store, id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const records = db.transaction(store).objectStore(store);
      const query = id === undefined ? records.getAll() : records.get(id);
      query.onsuccess = () => resolve(query.result);
      query.onerror = () => reject(query.error);
    });
  }

  async function save(group, spectra) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['libraries','spectra'], 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error || Error('Library storage was interrupted.'));
      transaction.objectStore('libraries').add(group);
      const store = transaction.objectStore('spectra');
      for (const spectrum of spectra) store.add(spectrum);
    });
  }

  async function load(reference, settings = referenceSettings) {
    const raw = await read('spectra', reference.id);
    if (!raw) throw Error('The reference is missing from the libraries installed in this Windows profile.');
    const result = await request('process', raw, settings);
    return {...reference, result};
  }

  if (platform === 'Windows') window.ramanDesktopLibraries = {
    load,
    catalog: async () => (await read('libraries')).flatMap(group => group.references),
    async *scan(mode, settings, status, isCurrent) {
      const id = mode.slice('local:'.length);
      const groups = id === 'all' ? await read('libraries') : [await read('libraries', id)].filter(Boolean);
      const references = groups.flatMap(group => group.references);
      if (!references.length) throw Error('Import a reference library before scanning.');
      for (const [index, reference] of references.entries()) {
        if (!isCurrent()) return;
        status('Scanning personal libraries · '+(index+1)+' / '+references.length);
        let processed;
        try { processed = await load(reference, settings); }
        catch (error) { processed = {...reference, error:error.message}; }
        yield processed;
      }
    }
  };

  async function parseReferenceFile(file) {
    const stem = file.name.replace(/\.[^.]+$/, '');
    const text = await file.text();
    if (/\.json$/i.test(file.name)) {
      const data = JSON.parse(text);
      const records = Array.isArray(data) ? data : data?.records ?? [data];
      if (!Array.isArray(records) || !records.length) throw Error('The file has no reference records.');
      return records.map((record, index) => {
        const x = record?.x, y = record?.y;
        const name = typeof record?.name === 'string' && record.name.trim() || stem + (records.length > 1 ? ' '+(index+1) : '');
        if (!Array.isArray(x) || !Array.isArray(y) || x.length < 10 || x.length !== y.length ||
            !x.every((value, i) => Number.isFinite(value) && (!i || value > x[i-1])) || !y.every(Number.isFinite)) {
          throw Error(name+' must have at least ten finite pairs and strictly increasing Raman shifts.');
        }
        return {x, y, name, laser:record.laser, powerMw:Number.isFinite(record.powerMw) && record.powerMw >= 0 ? record.powerMw : undefined};
      });
    }
    if (/\.(rod|cif)$/i.test(file.name)) {
      const reference = window.ramanReferences.parseRod(text);
      const mapped = await request('map', {header:['Raman shift','Intensity'],rows:reference.x.map((shift, i) => [shift,reference.y[i]])}, 0, 1);
      return [{...reference,...mapped}];
    }
    const table = await request('parse', text);
    if (table.needsMapping) throw Error('Use two columns or label the Raman shift and intensity columns.');
    const mapped = await request('map', table, table.suggestedX, table.suggestedY);
    return [{...mapped,name:stem}];
  }

  const header = document.querySelector('.suite-header');
  const commands = document.createElement('div');
  commands.className = 'desktop-commands';
  commands.innerHTML = `
    <div class="desktop-brand"><span class="desktop-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 19h18M3 15h4l3-9 3 10 3-5 2 4h3"/></svg></span>
      <div><strong>Raman Studio</strong><span>${platform} · v0.5.1</span></div></div>
    <div class="desktop-buttons">
      <button type="button" class="primary" id="desktopImportButton"><span aria-hidden="true">＋</span> Import spectra</button>
      ${platform === 'Windows' ? '<button type="button" id="desktopLibraryButton"><span aria-hidden="true">▤</span> Reference libraries</button>' : ''}
      <button type="button" id="desktopAboutButton">About</button>
      <label for="desktopTheme">Theme <select id="desktopTheme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
    </div>`;
  header.before(commands);
  const theme = document.getElementById('desktopTheme');
  const savedTheme = localStorage.getItem(themeKey);
  theme.value = ['system','light','dark'].includes(savedTheme) ? savedTheme : 'system';
  function applyTheme() {
    root.dataset.theme = theme.value === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme.value;
  }
  theme.addEventListener('change', () => { localStorage.setItem(themeKey,theme.value); applyTheme(); });
  systemTheme.addEventListener('change', applyTheme);
  applyTheme();
  document.getElementById('desktopImportButton').addEventListener('click', () => document.getElementById('files').click());

  function showDialog(dialog) {
    if (dialog.open) return;
    document.querySelector('dialog[open]')?.close();
    dialog.showModal();
  }

  if (platform === 'Windows') setupLibraryManager();
  function setupLibraryManager() {
    const manager = document.createElement('dialog');
    manager.className = 'workspace-dialog desktop-dialog';
    manager.setAttribute('aria-labelledby','desktopLibraryTitle');
    manager.innerHTML = `
      <form method="dialog" class="desktop-dialog-heading"><h2 id="desktopLibraryTitle">Reference libraries</h2><button aria-label="Close reference libraries">×</button></form>
      <p>Import spectra into a personal library stored in this Windows profile. Raman shifts must be in cm⁻¹.</p>
      <form id="desktopLibraryForm" class="desktop-library-form">
        <label>Library name <input id="desktopLibraryName" required></label>
        <label>Reference files <input id="desktopLibraryFiles" type="file" multiple required accept=".csv,.tsv,.txt,.dat,.asc,.xy,.json,.rod,.cif"></label>
        <p class="muted">Use one spectrum per CSV, TSV, text or Raman Open Database CIF/ROD file. JSON accepts one record, an array, or a <code>records</code> array. Each record needs <code>x</code> and <code>y</code> arrays and can include <code>name</code>, <code>laser</code> and <code>powerMw</code>.</p>
        <button class="primary" type="submit">Import library</button>
      </form>
      <p id="desktopLibraryStatus" role="status"></p>
      <section><h3>Installed personal libraries</h3><ul id="desktopLibraryList"></ul></section>`;
    document.body.append(manager);
    const status = document.getElementById('desktopLibraryStatus');
    const list = document.getElementById('desktopLibraryList');

    async function refreshLibraries(selected = choice.value) {
      const groups = (await read('libraries')).sort((first, second) => first.name.localeCompare(second.name));
      choice.querySelector('optgroup[data-personal]')?.remove();
      const options = document.createElement('optgroup');
      options.label = 'Personal libraries';
      options.dataset.personal = '';
      if (groups.length > 1) options.append(new Option('All personal libraries','local:all'));
      for (const group of groups) options.append(new Option(group.name+' ('+group.references.length+')','local:'+group.id));
      if (groups.length) choice.append(options);
      choice.value = Array.from(choice.options).some(option => option.value === selected) ? selected : 'bio';
      list.replaceChildren();
      if (!groups.length) {
        const empty = document.createElement('li');
        empty.textContent = 'No personal libraries imported yet.';
        list.append(empty);
      }
      for (const group of groups) {
        const row = document.createElement('li');
        const caption = document.createElement('span');
        caption.textContent = group.name+' · '+group.references.length+' spectra';
        const select = document.createElement('button');
        select.type = 'button';
        select.textContent = 'Use for matching';
        select.addEventListener('click', () => {
          choice.value = 'local:'+group.id;
          choice.dispatchEvent(new Event('change',{bubbles:true}));
          manager.close();
          window.ramanWorkspace.openReferences();
        });
        row.append(caption,select);
        list.append(row);
      }
    }

    document.getElementById('desktopLibraryButton').addEventListener('click', () => showDialog(manager));
    window.ramanDesktopLibraries.ready = refreshLibraries().catch(error => {
      status.textContent = 'Could not open personal libraries. '+error.message;
    });

    document.getElementById('desktopLibraryForm').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = event.submitter;
      const name = form.querySelector('#desktopLibraryName').value.trim();
      const files = Array.from(form.querySelector('#desktopLibraryFiles').files);
      if (!name || !files.length) { status.textContent = 'Enter a library name and choose reference files.'; return; }
      submit.disabled = true;
      try {
        const id = crypto.randomUUID();
        const group = {name, id, references:[]};
        const spectra = [];
        for (const file of files) {
          status.textContent = 'Reading '+file.name+'…';
          let records;
          try { records = await parseReferenceFile(file); }
          catch (error) { throw Error(file.name+' — '+error.message); }
          for (const {name, x, y, laser, powerMw} of records) {
            const id = crypto.randomUUID();
            group.references.push({id,name,laser,powerMw,library:'Local: '+group.name,localLibrary:group.id});
            spectra.push({id,x,y});
          }
        }
        await save(group,spectra);
        await refreshLibraries('local:'+id);
        choice.dispatchEvent(new Event('change',{bubbles:true}));
        form.reset();
        status.textContent = 'Imported '+spectra.length+' reference spectra. Select Use for matching to open the scan controls.';
        window.ramanHistory?.record('Imported personal reference library '+name);
      } catch (error) {
        status.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
  }

  const about = document.createElement('dialog');
  about.className = 'workspace-dialog desktop-dialog desktop-about';
  about.setAttribute('aria-labelledby','desktopAboutTitle');
  about.innerHTML = `
    <form method="dialog" class="desktop-dialog-heading"><h2 id="desktopAboutTitle">About Raman Studio</h2><button aria-label="Close About">×</button></form>
    <p class="desktop-about-version">Raman Studio 0.5.1 · ${platform} x64</p>
    <p>Preprocess Raman spectra, measure peaks and inspect candidate matches against bundled${platform === 'Windows' ? ' or personal' : ''} reference libraries. Sample analysis runs locally.</p>
    <section><h3>J.M. Lahiru Kavinda</h3><p>J.M. Lahiru Kavinda is a microbiologist developing scientific tools for microbiologists. He is an award-winning inventor.</p>
    <div class="desktop-links"><a href="https://lahirukavinda.com/" target="_blank" rel="noopener">Author website</a><a href="https://www.researchgate.net/profile/Jm-Lahiru-Kavinda" target="_blank" rel="noopener">ResearchGate</a></div></section>
    <section><h3>Project and citation</h3><div class="desktop-links"><a href="https://lahirukavinda.com/raman-studio/" target="_blank" rel="noopener">Project homepage</a><a href="https://github.com/jmlahiru/raman-studio" target="_blank" rel="noopener">Source and license</a><a href="https://doi.org/10.5281/zenodo.24901115" target="_blank" rel="noopener">Zenodo archive for V 0.5</a></div></section>`;
  document.body.append(about);
  document.getElementById('desktopAboutButton').addEventListener('click', () => showDialog(about));
})();

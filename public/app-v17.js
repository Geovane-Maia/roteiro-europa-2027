(function () {
  'use strict';

  const STORAGE_KEY = 'roteiro-viagem-v1';
  const THEME_KEY = 'roteiro-tema';
  const SYNC_KEY = 'roteiro-sync-v1';
  const SYNC_BASE_KEY = 'roteiro-sync-base-v1';
  const GEO_CACHE_KEY = 'roteiro-geo-v1';
  const DEVICE_KEY = 'roteiro-device-v1';
  const API_BASE = 'https://roteiro-sync-api-k52vcg.freebuff.site';
  const SYNC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const RING_C = 2 * Math.PI * 52;

  let sync = { code: '', status: 'off', lastSyncAt: 0, base: null, lastDoc: null, lastRemote: null };
  let syncPushTimer = null;
  let syncBusy = false;
  let catFilter = '';

  const CATEGORIES = {
    hotel: { label: 'Hospedagem', icon: '🛏️', color: '#3b82f6' },
    restaurant: { label: 'Restaurante', icon: '🍽️', color: '#f97316' },
    landmark: { label: 'Passeio', icon: '🏛️', color: '#a855f7' },
    museum: { label: 'Museu', icon: '🖼️', color: '#06b6d4' },
    shopping: { label: 'Compras', icon: '🛍️', color: '#ec4899' },
    park: { label: 'Parque', icon: '🌳', color: '#22c55e' },
    transport: { label: 'Transporte', icon: '🚆', color: '#64748b' },
    airport: { label: 'Aeroporto', icon: '✈️', color: '#64748b' },
    other: { label: 'Outro', icon: '⭐', color: '#94a3b8' }
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function uid() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function catOf(key) {
    return CATEGORIES[key] || CATEGORIES.other;
  }

  function parseDate(iso) {
    const p = String(iso || '').split('-').map(Number);
    return new Date(p[0] || 2027, (p[1] || 1) - 1, p[2] || 1, 12);
  }

  function toISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function fmtLong(iso) {
    try {
      return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(parseDate(iso));
    } catch (e) { return iso; }
  }

  function fmtDayMonth(iso) {
    const d = parseDate(iso);
    const month = new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(d).replace('.', '');
    return d.getDate() + ' ' + month;
  }

  function fmtShort(iso) {
    const d = parseDate(iso);
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function fmtRange(start, end) {
    const a = parseDate(start);
    const b = parseDate(end);
    if (a.getFullYear() === b.getFullYear()) {
      return fmtDayMonth(start) + ' – ' + fmtDayMonth(end) + ' de ' + b.getFullYear();
    }
    return fmtDayMonth(start) + ' de ' + a.getFullYear() + ' – ' + fmtDayMonth(end) + ' de ' + b.getFullYear();
  }

  // Valor do orçamento: aceita "25", "25,50" e "1.250,50". Devolve null quando o campo está vazio.
  function parseCost(value) {
    let v = String(value == null ? '' : value).trim().replace(/[^\d,.-]/g, '');
    if (!v) return null;
    if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');
    const n = Number(v);
    if (!isFinite(n) || n < 0) return null;
    return Math.round(n * 100) / 100;
  }

  function fmtMoney(n) {
    const num = Math.max(0, Number(n) || 0);
    const cents = Math.round(num * 100) % 100;
    const int = Math.floor(num).toLocaleString('pt-BR');
    return '€ ' + int + (cents ? ',' + String(cents).padStart(2, '0') : '');
  }

  function dayCost(day) {
    let sum = 0;
    (day.stops || []).forEach((s) => { sum += Number(s.cost) || 0; });
    return Math.round(sum * 100) / 100;
  }

  function tripCost(trip) {
    let sum = 0;
    (trip.days || []).forEach((d) => { sum += dayCost(d); });
    return Math.round(sum * 100) / 100;
  }

  function emojiFor(title) {
    const t = norm(title);
    if (t.includes('paris')) return '🇫🇷';
    if (t.includes('interlaken') || t.includes('suica') || t.includes('zurich') || t.includes('genebra')) return '🇨🇭';
    if (t.includes('floren') || t.includes('roma') || t.includes('veneza') || t.includes('milao') || t.includes('siena') || t.includes('italia')) return '🇮🇹';
    if (t.includes('lisboa') || t.includes('porto')) return '🇵🇹';
    return '🌍';
  }

  /* ---------- Tema ---------- */
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    const btn = $('#btn-theme');
    if (btn) {
      btn.textContent = t === 'dark' ? '☀️' : '🌙';
      btn.title = t === 'dark' ? 'Usar tema claro' : 'Usar tema escuro';
      btn.setAttribute('aria-label', btn.title);
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0d1320' : '#f4f1ea');
  }

  function initTheme() {
    let saved = '';
    try { saved = localStorage.getItem(THEME_KEY) || ''; } catch (e) { /* sem storage */ }
    if (saved !== 'dark' && saved !== 'light') {
      saved = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    applyTheme(saved);
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* sem storage */ }
  }

  /* ---------- Avisos e confete ---------- */
  function toast(message) {
    const wrap = $('#toasts');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 300);
    }, 2300);
  }

  function confetti() {
    if (reduceMotion) return;
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    const colors = ['#f97316', '#fbbf24', '#22c55e', '#3b82f6', '#ec4899', '#a855f7', '#06b6d4'];
    for (let i = 0; i < 90; i++) {
      const p = document.createElement('i');
      const size = 6 + Math.random() * 8;
      p.style.left = (Math.random() * 100) + 'vw';
      p.style.width = size + 'px';
      p.style.height = (size * (Math.random() > .4 ? 1 : .45)) + 'px';
      p.style.background = colors[Math.floor(Math.random() * colors.length)];
      if (Math.random() > .6) p.style.borderRadius = '50%';
      p.style.setProperty('--dur', (2.2 + Math.random() * 1.8) + 's');
      p.style.setProperty('--delay', (Math.random() * .5) + 's');
      p.style.setProperty('--drift', ((Math.random() - .5) * 220) + 'px');
      p.style.setProperty('--spin', (Math.random() > .5 ? 1 : -1) * (360 + Math.random() * 720) + 'deg');
      layer.appendChild(p);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 4600);
  }

  function burst(label) {
    if (reduceMotion || !label) return;
    const colors = ['#f97316', '#fbbf24', '#22c55e', '#3b82f6', '#ec4899'];
    const b = document.createElement('span');
    b.className = 'burst';
    for (let i = 0; i < 9; i++) {
      const dot = document.createElement('i');
      const angle = (Math.PI * 2 * i) / 9 + Math.random() * .5;
      const dist = 18 + Math.random() * 16;
      dot.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
      dot.style.setProperty('--dy', Math.round(Math.sin(angle) * dist) + 'px');
      dot.style.setProperty('--c', colors[i % colors.length]);
      b.appendChild(dot);
    }
    label.appendChild(b);
    setTimeout(() => b.remove(), 700);
  }

  /* ---------- Estado e gravação ---------- */
  const IDB_NAME = 'roteiro-viagem-db';
  const IDB_STORE = 'kv';
  const IDB_FILES = 'files';

  function defaultState() {
    return {
      trips: clone(TRIPS_DATA),
      done: {},
      skipped: {},
      activeTripId: TRIPS_DATA[0] ? TRIPS_DATA[0].id : '',
      query: '',
      savedAt: 0
    };
  }

  // Capas antigas apontavam para servidores externos. Se a viagem é do roteiro original, usa a cópia local.
  function fixLegacyCovers(trips) {
    if (!Array.isArray(trips)) return trips;
    trips.forEach((trip) => {
      if (!trip || typeof trip.cover !== 'string' || !/^https?:\/\//i.test(trip.cover)) return;
      const orig = TRIPS_DATA.find((t) => t && t.id === trip.id);
      if (orig && typeof orig.cover === 'string' && orig.cover && !/^https?:\/\//i.test(orig.cover)) trip.cover = orig.cover;
    });
    return trips;
  }

  function normalizeSaved(saved) {
    if (!saved || !Array.isArray(saved.trips) || !saved.trips.length) return null;
    return {
      trips: fixLegacyCovers(saved.trips),
      done: (saved.done && typeof saved.done === 'object') ? saved.done : {},
      skipped: (saved.skipped && typeof saved.skipped === 'object') ? saved.skipped : {},
      activeTripId: saved.activeTripId || saved.trips[0].id,
      query: '',
      savedAt: Number(saved.savedAt) || 0
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const fromLocal = normalizeSaved(JSON.parse(raw));
        if (fromLocal) return fromLocal;
      }
    } catch (e) { /* storage bloqueado ou corrompido: tenta o backup do aparelho */ }
    return defaultState();
  }

  // Backup em IndexedDB: sobrevive se o navegador limpar o localStorage.
  let dbPromise = null;

  function openDb() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('sem indexedDB'));
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(IDB_NAME, 2);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
          if (!db.objectStoreNames.contains(IDB_FILES)) db.createObjectStore(IDB_FILES);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('erro no indexedDB'));
      });
    }
    return dbPromise;
  }

  function idbGet(key) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    }));
  }

  function idbSet(key, value) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }

  const state = loadState();

  function statePayload() {
    return {
      trips: state.trips,
      done: state.done,
      skipped: state.skipped,
      activeTripId: state.activeTripId,
      savedAt: state.savedAt || Date.now()
    };
  }

  function updateSaveStatus(localOk) {
    const el = $('#save-status');
    if (!el) return;
    if (localOk) {
      const d = new Date();
      const time = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      el.textContent = '✓ Salvo às ' + time + ' neste aparelho';
      el.classList.remove('warn');
      el.classList.add('saved');
      el.classList.remove('pulse');
      void el.offsetWidth;
      el.classList.add('pulse');
    } else {
      el.textContent = '⚠ Não salvou aqui. Use Exportar para guardar uma cópia.';
      el.classList.remove('saved');
      el.classList.add('warn');
    }
  }

  function nextStamp() {
    return Math.max(Date.now(), (state.savedAt || 0) + 1);
  }

  function persistState() {
    const payload = statePayload();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(payload)); } catch (e) { /* ignora */ }
    idbSet('state', payload).catch(() => {});
  }

  function saveState(touch) {
    const isEdit = touch !== false;
    if (isEdit) state.savedAt = nextStamp();
    const payload = statePayload();
    let localOk = false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      localOk = true;
    } catch (e) { /* storage bloqueado ou cheio */ }
    idbSet('state', payload).then(() => {
      if (!localOk) updateSaveStatus(true);
    }).catch(() => {
      if (localOk) updateSaveStatus(true);
      else updateSaveStatus(false);
    });
    updateSaveStatus(localOk);
    if (isEdit && sync.code) scheduleSyncPush();
  }

  async function initStorage() {
    // Pede ao navegador para não apagar os dados do site/aparelho.
    try {
      if (navigator.storage && navigator.storage.persist) {
        const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
        if (!already) await navigator.storage.persist();
      }
    } catch (e) { /* navegador sem essa permissão */ }

    // Recupera o backup do aparelho se ele for mais novo (ou se o localStorage foi limpo).
    try {
      const backup = normalizeSaved(await idbGet('state'));
      if (backup && backup.savedAt > (state.savedAt || 0)) {
        state.trips = backup.trips;
        state.done = backup.done;
        state.skipped = backup.skipped;
        state.activeTripId = backup.trips.some((t) => t.id === backup.activeTripId) ? backup.activeTripId : backup.trips[0].id;
        state.query = '';
        state.savedAt = backup.savedAt;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(statePayload())); } catch (e) { /* ignora */ }
        render();
        toast('Dados recuperados do backup do aparelho 💾');
      } else if (state.savedAt > 0) {
        persistState();
      }
    } catch (e) { /* sem backup: segue com os dados atuais */ }

    const st = $('#save-status');
    if (st && !st.textContent) {
      st.textContent = '✓ Salvamento automático ligado';
      st.classList.add('saved');
    }
  }

  /* ---------- Anexos (ingressos e documentos) ---------- */
  // Ficam só neste aparelho, no IndexedDB; não vão para a sincronização.
  let fileIndex = {};
  let stopFilesOwner = '';
  let fileViewUrl = '';

  function filesOf(owner) {
    return fileIndex[owner] || [];
  }

  function filesGetAll() {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const req = db.transaction(IDB_FILES, 'readonly').objectStore(IDB_FILES).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    }));
  }

  function fileGet(id) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const req = db.transaction(IDB_FILES, 'readonly').objectStore(IDB_FILES).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    }));
  }

  function filePut(rec) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_FILES, 'readwrite');
      tx.objectStore(IDB_FILES).put(rec, rec.id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }

  function fileDelete(id) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_FILES, 'readwrite');
      tx.objectStore(IDB_FILES).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }

  function fileMeta(rec) {
    return { id: rec.id, owner: rec.owner, name: rec.name, type: rec.type, size: rec.size, addedAt: rec.addedAt };
  }

  function rebuildFileIndex(records) {
    fileIndex = {};
    records.forEach((rec) => {
      if (!rec || !rec.id || !rec.owner) return;
      if (!fileIndex[rec.owner]) fileIndex[rec.owner] = [];
      fileIndex[rec.owner].push(fileMeta(rec));
    });
    Object.keys(fileIndex).forEach((k) => fileIndex[k].sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0)));
  }

  async function initFiles() {
    try {
      rebuildFileIndex(await filesGetAll());
    } catch (e) { fileIndex = {}; }
    await loadPhotoDeleted();
    if (Object.keys(fileIndex).length) {
      renderDays();
      renderStopFiles();
    }
  }

  const FILE_MAX = 12 * 1024 * 1024;

  function fileTypeOk(type, name) {
    if (/^image\//i.test(type || '')) return true;
    if (type === 'application/pdf') return true;
    return /\.(pdf|jpe?g|png|webp|gif|heic|heif)$/i.test(name || '');
  }

  function fmtSize(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  function filesListHtml(owner) {
    const files = filesOf(owner);
    if (!files.length) return '';
    return files.map((f) =>
      '<span class="attach-chip">' +
        '<button type="button" class="attach-open" data-open-file="' + esc(f.id) + '" title="Abrir ' + esc(f.name) + '">' + (/^image\//i.test(f.type || '') ? '🖼️' : '📄') + ' ' + esc(f.name) + ' <small>' + esc(fmtSize(f.size)) + '</small></button>' +
        '<button type="button" class="attach-del" data-del-file="' + esc(f.id) + '" title="Remover anexo" aria-label="Remover ' + esc(f.name) + '">✕</button>' +
      '</span>'
    ).join('');
  }

  function renderStopFiles() {
    const list = document.getElementById('stop-files-list');
    if (!list) return;
    list.innerHTML = stopFilesOwner ? filesListHtml(stopFilesOwner) : '';
  }

  async function addFiles(owner, fileList) {
    if (!owner || !fileList || !fileList.length) return 0;
    let added = 0;
    for (const f of Array.from(fileList)) {
      if (!f) continue;
      if (!fileTypeOk(f.type, f.name)) { toast('📎 Só aceito fotos ou PDF: ' + f.name); continue; }
      if (f.size > FILE_MAX) { toast('📎 ' + f.name + ' é grande demais (máximo 12 MB)'); continue; }
      const rec = {
        id: uid(),
        owner: owner,
        name: String(f.name || 'arquivo').slice(0, 120),
        type: f.type || (/\.pdf$/i.test(f.name || '') ? 'application/pdf' : 'application/octet-stream'),
        size: f.size || 0,
        addedAt: Date.now(),
        blob: f
      };
      try {
        await filePut(rec);
        if (!fileIndex[owner]) fileIndex[owner] = [];
        fileIndex[owner].push(fileMeta(rec));
        added++;
      } catch (e) {
        toast('Não consegui guardar o arquivo. O espaço do aparelho pode estar cheio.');
      }
    }
    if (added) toast(added === 1 ? '📎 Arquivo anexado' : '📎 ' + added + ' arquivos anexados');
    return added;
  }

  async function removeFile(id) {
    const rec = await fileGet(id).catch(() => null);
    if (rec && !window.confirm('Remover o anexo “' + rec.name + '”?')) return;
    try { await fileDelete(id); } catch (e) { /* ignora */ }
    if (rec && fileIndex[rec.owner]) {
      fileIndex[rec.owner] = fileIndex[rec.owner].filter((f) => f.id !== id);
    }
    renderDays();
    renderStopFiles();
    renderDiaryFiles();
    toast('Anexo removido');
  }

  async function openFile(id) {
    const rec = await fileGet(id).catch(() => null);
    if (!rec || !rec.blob) { toast('Não encontrei este arquivo neste aparelho.'); return; }
    const dlg = document.getElementById('file-dialog');
    const view = document.getElementById('file-view');
    const title = document.getElementById('file-dialog-title');
    const newTab = document.getElementById('file-newtab');
    if (!dlg || !view) return;
    if (fileViewUrl) { try { URL.revokeObjectURL(fileViewUrl); } catch (e) { /* ignora */ } }
    fileViewUrl = URL.createObjectURL(rec.blob);
    if (title) title.textContent = rec.name;
    if (newTab) newTab.href = fileViewUrl;
    if (/^image\//i.test(rec.type || '')) {
      view.innerHTML = '<img class="file-img" src="' + fileViewUrl + '" alt="' + esc(rec.name) + '">';
    } else if (rec.type === 'application/pdf' || /\.pdf$/i.test(rec.name || '')) {
      view.innerHTML = '<iframe class="file-frame" src="' + fileViewUrl + '" title="' + esc(rec.name) + '"></iframe>';
    } else {
      view.innerHTML = '<p class="attach-empty">Este tipo de arquivo não abre aqui. Use “Abrir em nova aba”.</p>';
    }
    if (!dlg.open) dlg.showModal();
  }

  /* ---------- Fotos das paradas e linha do tempo ---------- */
  // Ficam no IndexedDB com o dono "photo:<id da parada>". Não vão para a sincronização.
  const PHOTO_MAX_INPUT = 20 * 1024 * 1024;
  const PHOTO_MAX_SIDE = 1600;
  const photoUrlBuckets = { day: [], dialog: [], timeline: [] };

  function photoOwner(stopId) {
    return 'photo:' + stopId;
  }

  function revokePhotoUrls(bucket) {
    photoUrlBuckets[bucket].forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) { /* ignora */ } });
    photoUrlBuckets[bucket] = [];
  }

  function loadPhotoThumbs(root, bucket) {
    if (!root) return;
    root.querySelectorAll('img[data-photo-thumb]').forEach((img) => {
      if (img.dataset.loaded) return;
      img.dataset.loaded = '1';
      const id = img.getAttribute('data-photo-thumb');
      fileGet(id).then((rec) => {
        if (!rec || !rec.blob) return;
        const u = URL.createObjectURL(rec.blob);
        photoUrlBuckets[bucket].push(u);
        img.src = u;
      }).catch(() => { /* ignora */ });
    });
  }

  // Diminui a foto antes de guardar: no máximo 1600 px no lado maior, JPEG 82%.
  function shrinkPhoto(file) {
    return new Promise((resolve) => {
      if (!/^image\//i.test(file.type || '') || /gif/i.test(file.type || '')) { resolve(file); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) { resolve(file); return; }
          const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(w, h));
          if (scale === 1 && file.size <= 600 * 1024) { resolve(file); return; }
          const cw = Math.max(1, Math.round(w * scale));
          const ch = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          canvas.toBlob((blob) => {
            resolve(blob && blob.size < file.size ? blob : file);
          }, 'image/jpeg', 0.82);
        } catch (e) { resolve(file); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  async function addPhotos(stopId, fileList) {
    if (!stopId || !fileList || !fileList.length) return 0;
    const owner = photoOwner(stopId);
    let added = 0;
    for (const f of Array.from(fileList)) {
      if (!f) continue;
      if (!/^image\//i.test(f.type || '') && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name || '')) { toast('📷 Só aceito fotos'); continue; }
      if (f.size > PHOTO_MAX_INPUT) { toast('📷 ' + (f.name || 'foto') + ' é grande demais'); continue; }
      let blob = f;
      try { blob = await shrinkPhoto(f); } catch (e) { blob = f; }
      if (blob.size > PHOTO_SYNC_MAX_BYTES) {
        try {
          const fitted = await fitPhotoForSync(blob);
          if (fitted.blob) blob = fitted.blob;
        } catch (e) { /* mantém a foto como está; a sincronização avisa se não couber */ }
      }
      const keptName = blob === f;
      const rec = {
        id: uid(),
        owner: owner,
        name: keptName ? String(f.name || 'foto').slice(0, 120) : ('foto-' + Date.now() + '-' + (added + 1) + '.jpg'),
        type: blob.type || f.type || 'image/jpeg',
        size: blob.size || f.size || 0,
        addedAt: Date.now() + added,
        blob: blob
      };
      try {
        await filePut(rec);
        if (!fileIndex[owner]) fileIndex[owner] = [];
        fileIndex[owner].push(fileMeta(rec));
        added++;
      } catch (e) {
        toast('Não consegui guardar a foto. O espaço do aparelho pode estar cheio.');
      }
    }
    if (added) {
      toast(added === 1 ? '📸 Foto guardada' : '📸 ' + added + ' fotos guardadas');
      if (sync.code) scheduleSyncPush();
    }
    return added;
  }

  async function removePhoto(id) {
    const rec = await fileGet(id).catch(() => null);
    if (!rec) return;
    if (!window.confirm('Remover esta foto?')) return;
    try { await fileDelete(id); } catch (e) { /* ignora */ }
    if (fileIndex[rec.owner]) fileIndex[rec.owner] = fileIndex[rec.owner].filter((f) => f.id !== id);
    if (sync.code) {
      photoDeleted[id] = Date.now();
      savePhotoDeleted();
      scheduleSyncPush();
    }
    renderDays();
    renderStopPhotos();
    if (isTimelineOpen()) refreshTimeline();
    toast('📸 Foto removida');
  }

  function stopPhotosHtml(stopId) {
    const photos = filesOf(photoOwner(stopId));
    if (!photos.length) return '';
    return '<div class="stop-photos">' + photos.map((p) =>
      '<button type="button" class="stop-photo" data-open-file="' + esc(p.id) + '" title="Abrir foto"><img data-photo-thumb="' + esc(p.id) + '" alt="Foto de ' + esc(p.name) + '"></button>'
    ).join('') + '</div>';
  }

  function renderStopPhotos() {
    const list = document.getElementById('stop-photos-list');
    if (!list) return;
    revokePhotoUrls('dialog');
    const photos = stopFilesOwner ? filesOf(photoOwner(stopFilesOwner)) : [];
    if (!photos.length) {
      list.innerHTML = '<p class="attach-empty">Nenhuma foto ainda.</p>';
      return;
    }
    list.innerHTML = photos.map((p) =>
      '<span class="photo-edit">' +
        '<button type="button" class="photo-edit-open" data-open-file="' + esc(p.id) + '" title="Abrir foto"><img data-photo-thumb="' + esc(p.id) + '" alt="Foto da parada"></button>' +
        '<button type="button" class="photo-edit-del" data-del-photo="' + esc(p.id) + '" title="Remover foto" aria-label="Remover foto">✕</button>' +
      '</span>'
    ).join('');
    loadPhotoThumbs(list, 'dialog');
  }

  function timelineGroups(trip) {
    const groups = [];
    trip.days.forEach((day, dayIndex) => {
      const items = [];
      day.stops.forEach((stop) => {
        filesOf(photoOwner(stop.id)).forEach((p) => items.push({ photo: p, stop: stop }));
      });
      items.sort((a, b) => (a.photo.addedAt || 0) - (b.photo.addedAt || 0));
      if (items.length) groups.push({ day: day, dayIndex: dayIndex, items: items });
    });
    return groups;
  }

  function timelineHtml(trip) {
    return timelineGroups(trip).map((g) =>
      '<section class="tl-day">' +
        '<header class="tl-day-head"><span class="tl-day-num">Dia ' + (g.dayIndex + 1) + '</span>' +
          '<h4>' + esc(fmtLong(g.day.date)) + '</h4>' +
          '<span class="tl-day-count">' + g.items.length + (g.items.length === 1 ? ' foto' : ' fotos') + '</span></header>' +
        '<ol class="tl-list">' +
          g.items.map((it) => {
            const d = new Date(it.photo.addedAt || 0);
            const time = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
            const cat = catOf(it.stop.category);
            return '<li class="tl-item">' +
              '<span class="tl-dot" style="--tl:' + cat.color + '" aria-hidden="true"></span>' +
              '<button type="button" class="tl-photo" data-open-file="' + esc(it.photo.id) + '" title="Ver foto em tamanho grande"><img data-photo-thumb="' + esc(it.photo.id) + '" alt="Foto de ' + esc(it.stop.title) + '"></button>' +
              '<div class="tl-info">' +
                '<strong>' + esc(it.stop.title) + '</strong>' +
                '<span class="tl-meta">' + cat.icon + ' ' + esc(cat.label) + ' · ' + time + '</span>' +
              '</div>' +
              '<button type="button" class="tl-del" data-del-photo="' + esc(it.photo.id) + '" title="Remover foto" aria-label="Remover foto">✕</button>' +
            '</li>';
          }).join('') +
        '</ol>' +
      '</section>'
    ).join('');
  }

  function isTimelineOpen() {
    const dlg = document.getElementById('timeline-dialog');
    return !!(dlg && dlg.open);
  }

  function refreshTimeline() {
    const body = document.getElementById('timeline-body');
    const sub = document.getElementById('timeline-sub');
    const trip = activeTrip();
    if (!body || !trip) return;
    revokePhotoUrls('timeline');
    const groups = timelineGroups(trip);
    const total = groups.reduce((n, g) => n + g.items.length, 0);
    if (sub) sub.textContent = trip.title + ' · ' + total + (total === 1 ? ' foto' : ' fotos');
    if (total) {
      body.innerHTML = timelineHtml(trip) + '<p id="timeline-sync-note" class="tl-sync"></p>';
    } else {
      body.innerHTML = '<div class="tl-empty"><span aria-hidden="true">📷</span><p>Nenhuma foto ainda.</p>' +
        '<p class="attach-empty">Abra uma parada, toque em ✏️ Editar e depois em “📷 Tirar foto”. As fotos aparecem aqui em ordem, dia por dia.</p></div>' +
        '<p id="timeline-sync-note" class="tl-sync"></p>';
    }
    loadPhotoThumbs(body, 'timeline');
    updatePhotoSyncUi();
  }

  function openTimeline() {
    const dlg = document.getElementById('timeline-dialog');
    if (!dlg) return;
    refreshTimeline();
    if (!dlg.open) dlg.showModal();
  }

  /* ---------- Sincronização das fotos (nuvem) ---------- */
  const PHOTO_DEL_KEY = 'roteiro-photo-del-v1';
  const PHOTO_SYNC_MAX_BYTES = 1800000; // foto maior que isso é reduzida antes de ir para a nuvem
  const PHOTO_SYNC_MAX_CHARS = 2400000; // limite do texto em base64 enviado à nuvem
  let photoDeleted = {};
  let photoSync = { running: false, lastAt: 0, error: '', problems: [], again: false };

  function savePhotoDeleted() {
    try { localStorage.setItem(PHOTO_DEL_KEY, JSON.stringify(photoDeleted)); } catch (e) { /* ignora */ }
    idbSet('photoDeleted', photoDeleted).catch(() => {});
  }

  async function loadPhotoDeleted() {
    try {
      const raw = localStorage.getItem(PHOTO_DEL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') photoDeleted = parsed;
      }
    } catch (e) { /* ignora */ }
    try {
      const saved = await idbGet('photoDeleted');
      if (saved && typeof saved === 'object') {
        Object.keys(saved).forEach((id) => {
          if (!photoDeleted[id] || Number(saved[id]) > Number(photoDeleted[id])) photoDeleted[id] = saved[id];
        });
      }
    } catch (e) { /* sem backup */ }
  }

  function photoCount() {
    return Object.keys(fileIndex).reduce((n, k) => n + (k.indexOf('photo:') === 0 ? fileIndex[k].length : 0), 0);
  }

  function findPhotoMeta(id) {
    const owners = Object.keys(fileIndex);
    for (let i = 0; i < owners.length; i++) {
      if (owners[i].indexOf('photo:') !== 0) continue;
      const hit = fileIndex[owners[i]].find((f) => f.id === id);
      if (hit) return hit;
    }
    return null;
  }

  function indexAddMeta(rec) {
    if (!fileIndex[rec.owner]) fileIndex[rec.owner] = [];
    const list = fileIndex[rec.owner];
    if (!list.some((f) => f.id === rec.id)) list.push(fileMeta(rec));
    list.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
  }

  function indexRemoveMeta(id, owner) {
    if (fileIndex[owner]) fileIndex[owner] = fileIndex[owner].filter((f) => f.id !== id);
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const s = String(fr.result || '');
        resolve(s.slice(s.indexOf(',') + 1));
      };
      fr.onerror = () => reject(fr.error || new Error('leitura'));
      fr.readAsDataURL(blob);
    });
  }

  function base64ToBlob(data, type) {
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: type || 'image/jpeg' });
  }

  // Reduz uma imagem para JPEG com o lado maior e a qualidade pedidos. Diz também se a imagem abriu.
  function encodeJpeg(blob, maxSide, quality) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) { resolve({ blob: null, decoded: true }); return; }
          const scale = Math.min(1, maxSide / Math.max(w, h));
          const cw = Math.max(1, Math.round(w * scale));
          const ch = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          canvas.toBlob((b) => resolve({ blob: b && b.size ? b : null, decoded: true }), 'image/jpeg', quality);
        } catch (e) { resolve({ blob: null, decoded: true }); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve({ blob: null, decoded: false }); };
      img.src = url;
    });
  }

  // Tenta deixar qualquer foto abaixo do limite da nuvem. Devolve { blob } ou { blob: null, error: 'size' | 'decode' }.
  async function fitPhotoForSync(blob) {
    if (blob.size <= PHOTO_SYNC_MAX_BYTES) return { blob: blob };
    const tries = [[1600, 0.8], [1280, 0.72], [1024, 0.64], [800, 0.55], [640, 0.45], [480, 0.4]];
    let decodedAny = false;
    for (let i = 0; i < tries.length; i++) {
      const out = await encodeJpeg(blob, tries[i][0], tries[i][1]);
      if (out.decoded) decodedAny = true;
      if (out.blob && out.blob.size <= PHOTO_SYNC_MAX_BYTES) return { blob: out.blob };
    }
    return { blob: null, error: decodedAny ? 'size' : 'decode' };
  }

  function updatePhotoMeta(rec) {
    const list = fileIndex[rec.owner] || [];
    const hit = list.find((f) => f.id === rec.id);
    if (hit) {
      hit.size = rec.size;
      hit.type = rec.type;
    }
  }

  function photoProblemText() {
    const list = photoSync.problems || [];
    if (!list.length) return '';
    if (list.length === 1) {
      return '⚠ “' + list[0].name + '” não foi para a nuvem: ' + list[0].reason + '. Ela continua salva neste aparelho.';
    }
    return '⚠ ' + list.length + ' fotos não foram para a nuvem: ' + list[0].reason + '. Elas continuam salvas neste aparelho.';
  }

  function photoSyncText() {
    const n = photoCount();
    if (!sync.code) {
      if (!n) return 'Nenhuma foto ainda';
      return n + (n === 1 ? ' foto só neste aparelho. Ative a sincronização para guardar na nuvem.' : ' fotos só neste aparelho. Ative a sincronização para guardar na nuvem.');
    }
    if (photoSync.running) return '☁️ Sincronizando fotos...';
    if (photoSync.error === 'old') return '⚠ O servidor precisa ser atualizado para guardar fotos na nuvem.';
    if (photoSync.error) return '⚠ Não consegui sincronizar as fotos agora. Tento de novo em instantes.';
    if (!n) return 'Nenhuma foto ainda';
    const problem = photoProblemText();
    if (problem) return problem;
    if (navigator.onLine === false) return n + (n === 1 ? ' foto guardada neste aparelho. Sem internet: envio à nuvem quando conectar.' : ' fotos guardadas neste aparelho. Sem internet: envio à nuvem quando conectar.');
    if (!photoSync.lastAt) return '☁️ ' + n + (n === 1 ? ' foto aguardando envio à nuvem' : ' fotos aguardando envio à nuvem');
    return '✓ ' + n + (n === 1 ? ' foto guardada neste aparelho e na nuvem' : ' fotos guardadas neste aparelho e na nuvem');
  }

  function updatePhotoSyncUi() {
    const info = document.getElementById('photo-sync-info');
    if (info) info.textContent = photoSyncText();
    const note = document.getElementById('timeline-sync-note');
    if (note) {
      note.textContent = photoSyncText();
      const bad = !!(photoSync.error || (photoSync.problems && photoSync.problems.length));
      note.className = 'tl-sync' + (bad ? ' err' : (sync.code && !photoSync.running && photoCount() ? ' ok' : ''));
    }
  }

  async function photoApiList() {
    const res = await fetch(API_BASE + '/photos/' + encodeURIComponent(sync.code), {
      headers: { 'Accept': 'application/json' },
      cache: 'no-store'
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('http ' + res.status);
    const data = await res.json();
    return data && Array.isArray(data.photos) ? data.photos : [];
  }

  async function photoApiGet(id) {
    const res = await fetch(API_BASE + '/photo/' + encodeURIComponent(sync.code) + '/' + encodeURIComponent(id), {
      headers: { 'Accept': 'application/json' },
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('http ' + res.status);
    return res.json();
  }

  async function photoApiPut(rec, data) {
    const res = await fetch(API_BASE + '/photo/' + encodeURIComponent(sync.code) + '/' + encodeURIComponent(rec.id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ owner: rec.owner, name: rec.name, type: rec.type, addedAt: rec.addedAt, size: rec.size, data: data })
    });
    if (!res.ok) throw new Error('http ' + res.status);
  }

  async function photoApiDelete(id) {
    const res = await fetch(API_BASE + '/photo/' + encodeURIComponent(sync.code) + '/' + encodeURIComponent(id), {
      method: 'DELETE',
      cache: 'no-store'
    });
    if (res.status === 404) return false;
    if (!res.ok) throw new Error('http ' + res.status);
    return true;
  }

  async function syncPhotos() {
    if (!sync.code || navigator.onLine === false) return;
    if (photoSync.running) { photoSync.again = true; return; }
    photoSync.running = true;
    photoSync.error = '';
    photoSync.problems = [];
    updatePhotoSyncUi();
    let changed = false;
    let received = 0;
    let pushed = 0;
    try {
      // 1) Remoções feitas neste aparelho saem também da nuvem.
      const pendingDel = Object.keys(photoDeleted);
      for (let i = 0; i < pendingDel.length; i++) {
        await photoApiDelete(pendingDel[i]);
        delete photoDeleted[pendingDel[i]];
        savePhotoDeleted();
      }
      // 2) Lista de fotos que estão na nuvem.
      const list = await photoApiList();
      if (list === null) { photoSync.error = 'old'; return; }
      const remote = {};
      list.forEach((r) => { if (r && r.id) remote[r.id] = r; });
      // 3) Fotos deste aparelho: apaga as removidas na nuvem e envia as que faltam.
      const owners = Object.keys(fileIndex).filter((k) => k.indexOf('photo:') === 0);
      for (let i = 0; i < owners.length; i++) {
        const metas = fileIndex[owners[i]].slice();
        for (let j = 0; j < metas.length; j++) {
          const meta = metas[j];
          const r = remote[meta.id];
          if (r && r.deleted) {
            try { await fileDelete(meta.id); } catch (e) { /* ignora */ }
            indexRemoveMeta(meta.id, owners[i]);
            changed = true;
            continue;
          }
          if (r) continue;
          let rec = await fileGet(meta.id).catch(() => null);
          if (!rec || !rec.blob) {
            photoSync.problems.push({ id: meta.id, name: meta.name || 'foto', reason: 'o conteúdo dela não está guardado neste aparelho' });
            continue;
          }
          if (rec.blob.size > PHOTO_SYNC_MAX_BYTES) {
            const fitted = await fitPhotoForSync(rec.blob);
            if (!fitted.blob) {
              photoSync.problems.push({
                id: rec.id,
                name: rec.name || meta.name || 'foto',
                reason: fitted.error === 'decode'
                  ? 'é grande demais para a nuvem e o navegador não conseguiu abrir a imagem para reduzir'
                  : 'é grande demais para a nuvem e mesmo reduzida passou do limite'
              });
              continue;
            }
            rec = {
              id: rec.id,
              owner: rec.owner,
              name: rec.name,
              type: fitted.blob.type || 'image/jpeg',
              size: fitted.blob.size,
              addedAt: rec.addedAt,
              blob: fitted.blob
            };
            try { await filePut(rec); updatePhotoMeta(rec); changed = true; } catch (e) { /* envia o blob reduzido mesmo assim */ }
          }
          let data = '';
          try { data = await blobToBase64(rec.blob); } catch (e) { data = ''; }
          if (!data) {
            photoSync.problems.push({ id: rec.id, name: rec.name || 'foto', reason: 'não consegui ler a foto para enviar' });
            continue;
          }
          if (data.length > PHOTO_SYNC_MAX_CHARS) {
            photoSync.problems.push({ id: rec.id, name: rec.name || 'foto', reason: 'é grande demais para a nuvem' });
            continue;
          }
          await photoApiPut(rec, data);
          pushed++;
        }
      }
      // 4) Fotos novas da nuvem: baixa para este aparelho.
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        if (!r || !r.id || r.deleted) continue;
        if (findPhotoMeta(r.id)) continue;
        const full = await photoApiGet(r.id);
        if (!full || typeof full.data !== 'string') continue;
        let blob;
        try { blob = base64ToBlob(full.data, full.type); } catch (e) { continue; }
        const rec = {
          id: r.id,
          owner: full.owner || r.owner || '',
          name: full.name || r.name || 'foto.jpg',
          type: full.type || r.type || 'image/jpeg',
          size: blob.size || 0,
          addedAt: Number(full.addedAt || r.addedAt) || Date.now(),
          blob: blob
        };
        if (!rec.owner) continue;
        await filePut(rec);
        indexAddMeta(rec);
        received++;
        changed = true;
      }
      photoSync.lastAt = Date.now();
      if (changed) {
        renderDays();
        renderStopPhotos();
        if (isTimelineOpen()) refreshTimeline();
      }
      if (received) toast('📸 ' + received + (received === 1 ? ' foto recebida da nuvem' : ' fotos recebidas da nuvem'));
      else if (pushed) toast('☁️ ' + pushed + (pushed === 1 ? ' foto enviada à nuvem' : ' fotos enviadas à nuvem'));
    } catch (err) {
      photoSync.error = 'error';
    } finally {
      photoSync.running = false;
      updatePhotoSyncUi();
      if (photoSync.again) { photoSync.again = false; syncPhotos(); }
    }
  }

  /* ---------- Desfazer e refazer ---------- */
  const UNDO_LIMIT = 20;
  let undoStack = [];
  let redoStack = [];

  function updateUndoButtons() {
    const undoBtn = $('#btn-undo');
    const redoBtn = $('#btn-redo');
    if (undoBtn) {
      const has = undoStack.length > 0;
      undoBtn.disabled = !has;
      const label = has ? 'Desfazer: ' + undoStack[undoStack.length - 1].label : 'Nada para desfazer';
      undoBtn.title = label;
      undoBtn.setAttribute('aria-label', label);
    }
    if (redoBtn) {
      const has = redoStack.length > 0;
      redoBtn.disabled = !has;
      const label = has ? 'Refazer: ' + redoStack[redoStack.length - 1].label : 'Nada para refazer';
      redoBtn.title = label;
      redoBtn.setAttribute('aria-label', label);
    }
  }

  function persistHistory() {
    idbSet('history', { undo: undoStack, redo: redoStack }).catch(() => {});
  }

  function pushUndo(label) {
    undoStack.push({
      label: label,
      trips: clone(state.trips),
      done: clone(state.done),
      skipped: clone(state.skipped),
      activeTripId: state.activeTripId
    });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    redoStack = [];
    updateUndoButtons();
    persistHistory();
  }

  function clearHistory() {
    if (!undoStack.length && !redoStack.length) return;
    undoStack = [];
    redoStack = [];
    updateUndoButtons();
    persistHistory();
  }

  function applyHistorySnapshot(snap) {
    state.trips = clone(snap.trips);
    state.done = clone(snap.done);
    state.skipped = clone(snap.skipped || {});
    state.activeTripId = snap.activeTripId && state.trips.some((t) => t.id === snap.activeTripId)
      ? snap.activeTripId : (state.trips[0] ? state.trips[0].id : '');
    state.query = '';
    saveState();
    render();
  }

  function doUndo() {
    if (!undoStack.length) return;
    const action = undoStack.pop();
    redoStack.push({
      label: action.label,
      trips: clone(state.trips),
      done: clone(state.done),
      skipped: clone(state.skipped),
      activeTripId: state.activeTripId
    });
    if (redoStack.length > UNDO_LIMIT) redoStack.shift();
    applyHistorySnapshot(action);
    updateUndoButtons();
    persistHistory();
    toast('↶ Desfeito: ' + action.label);
  }

  function doRedo() {
    if (!redoStack.length) return;
    const action = redoStack.pop();
    undoStack.push({
      label: action.label,
      trips: clone(state.trips),
      done: clone(state.done),
      skipped: clone(state.skipped),
      activeTripId: state.activeTripId
    });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    applyHistorySnapshot(action);
    updateUndoButtons();
    persistHistory();
    toast('↷ Refeito: ' + action.label);
  }

  async function initHistory() {
    try {
      const saved = await idbGet('history');
      if (saved && Array.isArray(saved.undo) && Array.isArray(saved.redo) && !undoStack.length && !redoStack.length) {
        const clean = (arr) => arr.slice(-UNDO_LIMIT).map((snap) => {
          if (snap && typeof snap === 'object') delete snap.emergency;
          return snap;
        });
        undoStack = clean(saved.undo);
        redoStack = clean(saved.redo);
      }
    } catch (e) { /* sem histórico salvo */ }
    persistHistory();
    updateUndoButtons();
  }

  // Mantém abas abertas do mesmo site em sincronia.
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const other = normalizeSaved(JSON.parse(e.newValue));
      if (!other) return;
      state.trips = other.trips;
      state.done = other.done;
      state.skipped = other.skipped;
      state.activeTripId = other.activeTripId;
      state.savedAt = other.savedAt;
      state.query = '';
      render();
    } catch (err) { /* ignora valor inválido */ }
  });

  // Salva ao esconder ou fechar a página (garante a última alteração).
  window.addEventListener('pagehide', () => { if (state.savedAt) saveState(false); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && state.savedAt) saveState(false);
  });

  function activeTrip() {
    return state.trips.find((t) => t.id === state.activeTripId) || state.trips[0] || null;
  }

  function tripStats(trip) {
    let total = 0;
    let done = 0;
    trip.days.forEach((d) => d.stops.forEach((s) => {
      total++;
      if (state.done[s.id]) done++;
    }));
    return { total, done, days: trip.days.length };
  }

  function findDay(dayId) {
    for (let ti = 0; ti < state.trips.length; ti++) {
      const trip = state.trips[ti];
      for (let di = 0; di < trip.days.length; di++) {
        if (trip.days[di].id === dayId) return { trip, day: trip.days[di], dayIndex: di };
      }
    }
    return null;
  }

  function findStop(stopId) {
    for (const trip of state.trips) {
      for (let di = 0; di < trip.days.length; di++) {
        const day = trip.days[di];
        const index = day.stops.findIndex((s) => s.id === stopId);
        if (index !== -1) return { trip, day, dayIndex: di, stop: day.stops[index], index };
      }
    }
    return null;
  }

  function findFirstPending(trip) {
    for (let di = 0; di < trip.days.length; di++) {
      const day = trip.days[di];
      for (const stop of day.stops) {
        if (!state.done[stop.id] && !state.skipped[stop.id]) return { day, dayIndex: di, stop };
      }
    }
    return null;
  }

  function mapUrl(trip, stop) {
    let query;
    if (typeof stop.lat === 'number' && typeof stop.lng === 'number') {
      query = stop.lat + ',' + stop.lng;
    } else if (stop.address) {
      query = stop.address + ', ' + trip.title;
    } else {
      query = stop.title + ', ' + trip.title;
    }
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
  }

  function hasCoords(stop) {
    return typeof stop.lat === 'number' && typeof stop.lng === 'number';
  }

  function stopLatLng(stop) {
    return stop.lat + ',' + stop.lng;
  }

  function stopDestination(trip, stop) {
    if (hasCoords(stop)) return stopLatLng(stop);
    return (stop.address ? stop.address + ', ' : '') + stop.title + ', ' + trip.title;
  }

  function directionsUrl(trip, stop) {
    return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(stopDestination(trip, stop)) + '&travelmode=walking';
  }

  function routeUrl(points) {
    if (!points.length) return '';
    const destination = points[points.length - 1];
    if (points.length === 1) {
      return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination) + '&travelmode=walking';
    }
    const waypoints = points.slice(1, -1);
    let url = 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(points[0]) +
      '&destination=' + encodeURIComponent(destination) + '&travelmode=walking';
    if (waypoints.length) url += '&waypoints=' + waypoints.map(encodeURIComponent).join('%7C');
    return url;
  }

  // O Google Maps aceita até 9 pontos intermediários por rota. Dias longos são divididos em trechos.
  const ROUTE_MAX_POINTS = 10;

  function routeChunks(points) {
    if (!points.length) return [];
    if (points.length <= ROUTE_MAX_POINTS) return [points];
    const chunks = [];
    let start = 0;
    while (start < points.length - 1 && chunks.length < 12) {
      const end = Math.min(start + ROUTE_MAX_POINTS - 1, points.length - 1);
      chunks.push(points.slice(start, end + 1));
      start = end;
    }
    return chunks;
  }

  /* ---------- Render ---------- */
  function render() {
    renderTabs();
    renderCountdown();
    renderTrip();
    updateScrollEffects();
  }

  function renderTabs() {
    const nav = $('#trip-tabs');
    nav.innerHTML = state.trips.map((t) => {
      const active = t.id === state.activeTripId;
      return '<button type="button" class="trip-tab' + (active ? ' active' : '') + '" data-trip="' + esc(t.id) + '"' +
        (active ? ' aria-current="true"' : '') + '>' +
        '<span class="tab-flag" aria-hidden="true">' + emojiFor(t.title) + '</span>' +
        '<span><span class="tab-name">' + esc(t.title) + '</span><span class="tab-dates">' + esc(fmtRange(t.startDate, t.endDate)) + '</span></span>' +
        '</button>';
    }).join('');
  }

  function renderCountdown() {
    const elC = $('#countdown');
    const trips = state.trips.slice().sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
    if (!trips.length) { elC.textContent = ''; return; }
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    const first = trips[0];
    const last = trips[trips.length - 1];
    const start = parseDate(first.startDate);
    const end = parseDate(last.endDate);
    const diff = Math.round((start - today) / 86400000);
    if (diff > 0) {
      elC.textContent = 'Faltam ' + diff + (diff === 1 ? ' dia' : ' dias') + ' para ' + first.title + ' ✨';
    } else if (today <= end) {
      elC.textContent = 'Viagem em andamento ✨';
    } else {
      elC.textContent = 'Roteiro concluído';
    }
  }

  /* ---------- Modo durante a viagem ---------- */
  function todayISO() {
    return toISO(new Date());
  }

  function ongoingTrip() {
    const today = todayISO();
    return state.trips.find((t) => t && t.startDate && t.endDate && t.startDate <= today && today <= t.endDate) || null;
  }

  function nextTravelStop(trip) {
    const today = todayISO();
    let start = trip.days.findIndex((d) => d.date >= today);
    if (start === -1) start = trip.days.length;
    for (let di = start; di < trip.days.length; di++) {
      const day = trip.days[di];
      for (const stop of day.stops) {
        if (!state.done[stop.id] && !state.skipped[stop.id]) return { day: day, dayIndex: di, stop: stop, isToday: day.date === today };
      }
    }
    return null;
  }

  function travelMode() {
    const trip = activeTrip();
    if (!trip) return null;
    const today = todayISO();
    if (!trip.startDate || !trip.endDate || today < trip.startDate || today > trip.endDate) return null;
    const todayDay = trip.days.find((d) => d.date === today) || null;
    const todayIndex = todayDay ? trip.days.indexOf(todayDay) : -1;
    return { trip: trip, today: today, todayDay: todayDay, todayIndex: todayIndex, next: nextTravelStop(trip) };
  }

  function stopFactList(stop) {
    const out = [];
    if (stop.hours) out.push('<span class="fact">🕒 ' + esc(stop.hours) + '</span>');
    if (stop.price) out.push('<span class="fact">💶 ' + esc(stop.price) + '</span>');
    if (typeof stop.cost === 'number' && stop.cost > 0) out.push('<span class="fact">💳 ' + fmtMoney(stop.cost) + '</span>');
    if (stop.duration) out.push('<span class="fact">⏱️ ' + esc(stop.duration) + '</span>');
    return out;
  }

  function stopFactsHtml(stop) {
    const facts = stopFactList(stop);
    return facts.length ? '<p class="stop-facts">' + facts.join('') + '</p>' : '';
  }

  function todayFactsHtml(stop) {
    const facts = stopFactList(stop);
    return facts.length ? '<span class="today-next-facts">' + facts.join('') + '</span>' : '';
  }

  function safeHttpUrl(value) {
    const v = String(value || '').trim();
    if (!v) return '';
    const withProto = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v;
    return /^https?:\/\//i.test(withProto) ? withProto.slice(0, 300) : '';
  }

  function stopLinksHtml(stop) {
    const parts = [];
    if (stop.phone) {
      const tel = String(stop.phone).replace(/[^\d+]/g, '');
      if (tel.replace(/\D/g, '').length >= 4) parts.push('<a class="stop-link" href="tel:' + esc(tel) + '">📞 ' + esc(stop.phone) + '</a>');
    }
    const url = safeHttpUrl(stop.booking);
    if (url) parts.push('<a class="stop-link" href="' + esc(url) + '" target="_blank" rel="noopener">🎟️ Reserva / ingresso</a>');
    return parts.length ? '<p class="stop-links">' + parts.join('') + '</p>' : '';
  }

  function attachmentsHtml(owner) {
    const files = filesOf(owner);
    if (!files.length) return '';
    return '<div class="stop-files">' + files.map((f) =>
      '<button type="button" class="stop-file" data-open-file="' + esc(f.id) + '" title="Abrir ' + esc(f.name) + '">' + (/^image\//i.test(f.type || '') ? '🖼️' : '📄') + ' ' + esc(f.name) + '</button>'
    ).join('') + '</div>';
  }

  function todayCardHtml(tm) {
    if (!tm) return '';
    const trip = tm.trip;
    let dayLabel = 'Viagem em andamento';
    if (tm.todayDay) {
      dayLabel = 'Dia ' + (tm.todayIndex + 1) + ' de ' + trip.days.length + ' · ' + fmtLong(tm.todayDay.date);
    }
    const next = tm.next;
    let body;
    if (next) {
      const s = next.stop;
      const cat = catOf(s.category);
      const when = (next.isToday ? 'Hoje' : 'Dia ' + (next.dayIndex + 1) + ' · ' + fmtShort(next.day.date)) + (s.time ? ' · ' + s.time : '');
      body =
        '<div class="today-next">' +
          '<span class="today-next-label">Próxima parada</span>' +
          '<strong class="today-next-title">' + esc(s.title) + '</strong>' +
          '<span class="today-next-meta">' + cat.icon + ' ' + esc(cat.label) + ' · ' + esc(when) + '</span>' +
          (s.address ? '<span class="today-next-address">📍 ' + esc(s.address) + '</span>' : '') +
          todayFactsHtml(s) +
        '</div>' +
        '<div class="today-actions">' +
          '<a class="btn btn-primary today-btn" href="' + esc(directionsUrl(trip, s)) + '" target="_blank" rel="noopener">🧭 Ir até aqui</a>' +
          '<button type="button" class="btn today-btn today-done" data-act="done-next" data-stop="' + esc(s.id) + '">✓ Concluir</button>' +
          '<button type="button" class="btn today-btn today-later" data-act="postpone-next" data-stop="' + esc(s.id) + '">⏭ Adiar</button>' +
          '<button type="button" class="btn today-btn today-skip" data-act="skip-next" data-stop="' + esc(s.id) + '">Pular</button>' +
          (tm.todayDay ? '<button type="button" class="btn btn-ghost today-btn" data-act="today-day">Ver o dia</button>' : '') +
        '</div>';
    } else {
      body =
        '<div class="today-next">' +
          '<span class="today-next-label">Tudo certo</span>' +
          '<strong class="today-next-title">Nenhuma parada pendente de hoje em diante 🎉</strong>' +
        '</div>' +
        (tm.todayDay ? '<div class="today-actions"><button type="button" class="btn today-btn" data-act="today-day">Ver o dia</button></div>' : '');
    }
    return '<section class="today-card" id="today-card" aria-label="Hoje na viagem">' +
      '<div class="today-head"><span class="today-badge">HOJE</span><span class="today-date">' + esc(dayLabel) + '</span></div>' +
      body +
    '</section>';
  }

  function refreshTravelCard() {
    const tm = travelMode();
    document.body.classList.toggle('travel-mode', !!tm);
    const old = document.getElementById('today-card');
    const html = todayCardHtml(tm);
    if (!html) {
      if (old) old.remove();
    } else if (old) {
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      old.replaceWith(tmp.firstElementChild);
    } else {
      const hero = document.querySelector('.trip-hero');
      if (hero) hero.insertAdjacentHTML('beforebegin', html);
    }

    document.querySelectorAll('.stop.is-next').forEach((el) => {
      el.classList.remove('is-next');
      const tag = el.querySelector('.next-tag');
      if (tag) tag.remove();
    });
    if (tm && tm.next) {
      const card = document.querySelector('.stop[data-stop="' + tm.next.stop.id + '"]');
      if (card) {
        card.classList.add('is-next');
        const main = card.querySelector('.stop-main');
        if (main && !main.querySelector('.next-tag')) main.insertAdjacentHTML('afterbegin', '<span class="next-tag">Próxima parada</span>');
      }
    }
  }

  function renderTrip() {
    const app = $('#app');
    const trip = activeTrip();
    if (!trip) {
      app.innerHTML = '<p class="empty">Nenhuma viagem por aqui. Use “+ Nova viagem” para começar.</p>';
      return;
    }

    if (tripMap) { try { tripMap.remove(); } catch (e) { /* ignora */ } tripMap = null; }
    const tm = travelMode();
    document.body.classList.toggle('travel-mode', !!tm);
    const st = tripStats(trip);
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    const offset = RING_C * (1 - pct / 100);
    const totalCost = tripCost(trip);

    const dayNav = trip.days.map((d, i) => {
      const isToday = tm && d.date === tm.today;
      return '<a class="day-pill' + (isToday ? ' is-today' : '') + '" href="#day-' + esc(d.id) + '">' +
        (isToday ? 'Hoje · Dia ' + (i + 1) : 'Dia ' + (i + 1) + ' · ' + fmtShort(d.date)) + '</a>';
    }).join('');

    app.innerHTML =
      '<div class="print-head" aria-hidden="true">' +
        '<h2>' + esc(trip.title) + '</h2>' +
        '<p>' + esc(fmtRange(trip.startDate, trip.endDate)) + ' · ' + st.days + (st.days === 1 ? ' dia' : ' dias') + ' · ' + st.total + (st.total === 1 ? ' parada' : ' paradas') + (totalCost > 0 ? ' · ' + fmtMoney(totalCost) : '') + '</p>' +
      '</div>' +
      todayCardHtml(tm) +
      '<section class="trip-hero' + (trip.cover ? '' : ' no-cover') + '">' +
        '<div class="hero-art" aria-hidden="true"' + (trip.cover ? ' style="--cover: url(&quot;' + esc(trip.cover) + '&quot;)"' : '') + '></div>' +
        '<div class="hero-inner">' +
          '<div class="hero-text">' +
            '<p class="hero-kicker">' + emojiFor(trip.title) + ' ' + esc(fmtRange(trip.startDate, trip.endDate)) + '</p>' +
            '<h2>' + esc(trip.title) + '</h2>' +
            '<p class="hero-meta"><span>' + st.days + (st.days === 1 ? ' dia' : ' dias') + '</span><span class="dot">•</span><span>' + st.total + (st.total === 1 ? ' parada' : ' paradas') + '</span>' +
              (totalCost > 0 ? '<span class="dot">•</span><span>' + fmtMoney(totalCost) + '</span>' : '') + '</p>' +
            '<div class="hero-weather-row"><p class="hero-weather" id="hero-weather" hidden></p></div>' +
            '<button type="button" id="hero-next" class="hero-next" data-act="goto-next"></button>' +
          '</div>' +
          '<div class="ring" role="img" aria-label="Progresso da viagem: ' + pct + '% concluído">' +
            '<svg viewBox="0 0 120 120" aria-hidden="true">' +
              '<defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#fb7185"/></linearGradient></defs>' +
              '<circle class="ring-track" cx="60" cy="60" r="52"></circle>' +
              '<circle class="ring-fill" id="ring-fill" cx="60" cy="60" r="52" stroke-dasharray="' + RING_C.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '"></circle>' +
            '</svg>' +
            '<div class="ring-center"><strong id="stat-pct">' + pct + '%</strong><span><span id="stat-done">' + st.done + '</span>/<span id="stat-total">' + st.total + '</span></span></div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<div class="trip-toolbar">' +
        '<nav class="day-nav" aria-label="Dias da viagem">' + dayNav +
          '<button type="button" class="btn btn-small" data-act="add-day" title="Adicionar um dia no fim desta viagem">+ Dia</button>' +
        '</nav>' +
        '<div class="search"><input id="search-input" type="search" placeholder="Buscar parada..." aria-label="Buscar parada" value="' + esc(state.query) + '">' +
          '<select id="cat-filter" class="cat-filter" aria-label="Filtrar por categoria">' +
            '<option value="">Todas as categorias</option>' +
            Object.keys(CATEGORIES).map((k) => '<option value="' + k + '"' + (catFilter === k ? ' selected' : '') + '>' + CATEGORIES[k].icon + ' ' + CATEGORIES[k].label + '</option>').join('') +
          '</select>' +
        '</div>' +
      '</div>' +
      tripExtrasHtml(trip) +
      '<div id="days"></div>';

    renderNext();
    renderDays();
    setupTripExtras();
    loadHeroWeather(trip);
  }

  function renderNext() {
    const btn = $('#hero-next');
    const trip = activeTrip();
    if (!btn || !trip) return;
    const pending = findFirstPending(trip);
    if (!pending) {
      btn.classList.add('is-done');
      btn.style.pointerEvents = 'none';
      btn.innerHTML = '<span class="next-pin" aria-hidden="true">🎉</span><span class="next-text"><span class="next-label">Tudo pronto</span><span class="next-title">Todas as paradas concluídas!</span></span>';
      return;
    }
    btn.classList.remove('is-done');
    btn.style.pointerEvents = '';
    btn.dataset.stop = pending.stop.id;
    const when = 'Dia ' + (pending.dayIndex + 1) + (pending.stop.time ? ' · ' + pending.stop.time : '');
    btn.setAttribute('aria-label', 'Ir para a próxima parada: ' + pending.stop.title);
    btn.innerHTML = '<span class="next-pin" aria-hidden="true">➜</span><span class="next-text"><span class="next-label">Próxima parada</span><span class="next-title">' + esc(pending.stop.title) + '</span><span class="next-when">' + esc(when) + '</span></span>';
  }

  function updateStats() {
    const trip = activeTrip();
    if (!trip) return;
    const st = tripStats(trip);
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    const elDone = $('#stat-done');
    const elTotal = $('#stat-total');
    const elPct = $('#stat-pct');
    const ring = $('#ring-fill');
    if (elDone) elDone.textContent = st.done;
    if (elTotal) elTotal.textContent = st.total;
    if (elPct) elPct.textContent = pct + '%';
    if (ring) ring.style.strokeDashoffset = (RING_C * (1 - pct / 100)).toFixed(2);
    const ringWrap = $('.ring');
    if (ringWrap) ringWrap.setAttribute('aria-label', 'Progresso da viagem: ' + pct + '% concluído');
    renderNext();
    refreshTravelCard();
  }

  let activeMaps = [];

  function destroyMaps() {
    activeMaps.forEach((m) => { try { m.remove(); } catch (e) { /* ignora */ } });
    activeMaps = [];
  }

  function routeButtonsHtml(locatedStops) {
    const points = locatedStops.map(stopLatLng);
    const chunks = routeChunks(points);
    if (!chunks.length) return '';
    if (chunks.length === 1) {
      return '<div class="map-routes"><a class="btn btn-small btn-route" href="' + esc(routeUrl(chunks[0])) + '" target="_blank" rel="noopener" title="Abrir a rota do dia no Google Maps">🧭 Abrir rota no Google Maps</a></div>';
    }
    let pos = 0;
    const btns = chunks.map((chunk, i) => {
      const from = pos + 1;
      const to = pos + chunk.length;
      pos = to - 1;
      return '<a class="btn btn-small btn-route" href="' + esc(routeUrl(chunk)) + '" target="_blank" rel="noopener" title="Abrir este trecho da rota no Google Maps">🧭 Rota ' + (i + 1) + ' · paradas ' + from + '–' + to + '</a>';
    }).join('');
    return '<div class="map-routes">' + btns + '</div>';
  }

  function initMaps(specs) {
    if (typeof L === 'undefined') return;
    specs.forEach((spec) => {
      const el = document.getElementById(spec.id);
      if (!el) return;
      try {
        const map = L.map(el, { scrollWheelZoom: false });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
        }).addTo(map);
        const latlngs = [];
        spec.stops.forEach((item) => {
          const s = item.stop;
          const ll = [s.lat, s.lng];
          latlngs.push(ll);
          const color = catOf(s.category).color;
          const icon = L.divIcon({
            className: 'trip-pin-wrap',
            html: '<span class="trip-pin' + (state.done[s.id] ? ' is-done' : '') + '" style="--pin:' + color + '">' + item.num + '</span>',
            iconSize: [30, 30],
            iconAnchor: [15, 15],
            popupAnchor: [0, -15]
          });
          const popup = '<div class="trip-popup">' +
            '<strong>' + item.num + '. ' + esc(s.title) + '</strong>' +
            (s.time ? '<span>' + esc(s.time) + '</span>' : '') +
            (s.address ? '<small>' + esc(s.address) + '</small>' : '') +
            '<a href="' + esc(mapUrl(spec.trip, s)) + '" target="_blank" rel="noopener">Ver no Google Maps ↗</a>' +
          '</div>';
          L.marker(ll, { icon: icon, title: s.title }).addTo(map).bindPopup(popup);
        });
        if (latlngs.length > 1) {
          L.polyline(latlngs, { color: '#e8590c', weight: 3, opacity: .85, dashArray: '2 8', lineCap: 'round' }).addTo(map);
        }
        if (latlngs.length === 1) map.setView(latlngs[0], 15);
        else map.fitBounds(L.latLngBounds(latlngs), { padding: [28, 28], maxZoom: 16 });
        setTimeout(() => { try { map.invalidateSize(); } catch (e) { /* ignora */ } }, 80);
        addLocateControl(map);
        if (lastUserLoc) drawUserLocation(map, lastUserLoc);
        activeMaps.push(map);
      } catch (e) { /* mapa indisponível: o restante do dia continua funcionando */ }
    });
  }

  /* ---------- Trajeto a pé do dia (estimativa) ---------- */
  const WALK_KMH = 4.5;
  const STREET_FACTOR = 1.25;

  function haversineM(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function fmtWalkMin(min) {
    const m = Math.max(1, Math.round(min));
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return h + ' h' + (rest ? ' ' + String(rest).padStart(2, '0') : '');
  }

  function fmtDist(m) {
    if (m < 950) return Math.round(m / 10) * 10 + ' m';
    return (m / 1000).toFixed(1).replace('.', ',') + ' km';
  }

  function legsHtml(located) {
    if (!located || located.length < 2) return '';
    const legs = [];
    let totalM = 0;
    let totalMin = 0;
    for (let i = 0; i < located.length - 1; i++) {
      const a = located[i];
      const b = located[i + 1];
      const m = haversineM(a.stop.lat, a.stop.lng, b.stop.lat, b.stop.lng) * STREET_FACTOR;
      const min = (m / 1000 / WALK_KMH) * 60;
      totalM += m;
      totalMin += min;
      legs.push('<li><span class="leg-pair">' + a.num + ' → ' + b.num + '</span>' +
        '<span class="leg-title">' + esc(a.stop.title) + ' → ' + esc(b.stop.title) + '</span>' +
        '<span class="leg-walk">🚶 ≈ ' + fmtWalkMin(min) + ' · ' + fmtDist(m) + '</span></li>');
    }
    return '<details class="day-legs" aria-label="Trajeto a pé estimado do dia">' +
      '<summary class="legs-head"><span><span class="legs-caret" aria-hidden="true">▸</span> 🚶 A pé (estimativa)</span>' +
        '<span class="legs-total">Total: ≈ ' + fmtWalkMin(totalMin) + ' · ' + fmtDist(totalM) + '</span></summary>' +
      '<ul class="legs-list">' + legs.join('') + '</ul>' +
      '<p class="legs-note">Distância em linha reta ajustada para ruas, a 4,5 km/h. O caminho real pode ser diferente; use a rota do Google Maps para o trajeto exato.</p>' +
    '</details>';
  }

  /* ---------- Lista da viagem ---------- */
  function listContentHtml(trip) {
    const items = Array.isArray(trip.list) ? trip.list : [];
    return '<div class="list-box" id="trip-list-box">' +
      '<form class="list-add" data-list-add="1">' +
        '<input name="item" maxlength="120" placeholder="Novo item (ex.: adaptador de tomada)" aria-label="Novo item da lista" autocomplete="off">' +
        '<button type="submit" class="btn btn-small btn-primary">+ Item</button>' +
      '</form>' +
      (items.length
        ? '<ul class="list-items">' + items.map((i) =>
            '<li class="list-item' + (i.done ? ' done' : '') + '">' +
              '<label class="list-check"><input type="checkbox" data-act="list-toggle" data-id="' + esc(i.id) + '"' + (i.done ? ' checked' : '') + ' aria-label="Marcar ' + esc(i.text) + '"><span>' + esc(i.text) + '</span></label>' +
              '<button type="button" class="list-del" data-act="list-del" data-id="' + esc(i.id) + '" title="Remover item" aria-label="Remover ' + esc(i.text) + '">✕</button>' +
            '</li>').join('') + '</ul>'
        : '<p class="list-empty">Nada na lista ainda. Use para bagagem, compras e coisas para imprimir.</p>') +
    '</div>';
  }

  function tripExtrasHtml(trip) {
    let located = 0;
    trip.days.forEach((d) => d.stops.forEach((s) => { if (hasCoords(s)) located++; }));
    const items = Array.isArray(trip.list) ? trip.list : [];
    const count = items.length ? items.filter((i) => i.done).length + '/' + items.length : 'vazia';
    return '<div class="trip-extras">' +
      '<div class="trip-extra offline-card" id="offline-maps-card">' +
        '<div class="offline-body">' +
          '<button type="button" class="btn btn-small" data-act="offline-maps" id="btn-offline-maps">📥 Baixar mapas para uso offline</button>' +
          '<span id="offline-status" class="offline-status" role="status" aria-live="polite"></span>' +
        '</div>' +
      '</div>' +
      '<details class="trip-extra trip-map-card" id="trip-map-card">' +
        '<summary class="extra-head"><span class="extra-title"><span class="extra-caret" aria-hidden="true">▸</span> 🗺️ <strong>Mapa da viagem</strong></span>' +
          '<span class="extra-count">' + located + (located === 1 ? ' parada' : ' paradas') + '</span></summary>' +
        '<div class="trip-map-all" id="trip-map-all" role="region" aria-label="Mapa com todas as paradas da viagem"></div>' +
      '</details>' +
      '<details class="trip-extra trip-list-card" id="trip-list-card">' +
        '<summary class="extra-head"><span class="extra-title"><span class="extra-caret" aria-hidden="true">▸</span> 🧳 <strong>Lista da viagem</strong></span>' +
          '<span class="extra-count" id="trip-list-count">' + count + '</span></summary>' +
        listContentHtml(trip) +
      '</details>' +
    '</div>';
  }

  function refreshListCount() {
    const trip = activeTrip();
    const el = document.getElementById('trip-list-count');
    if (!trip || !el) return;
    const items = Array.isArray(trip.list) ? trip.list : [];
    el.textContent = items.length ? items.filter((i) => i.done).length + '/' + items.length : 'vazia';
  }

  /* ---------- Mapa com todas as paradas ---------- */
  let tripMap = null;

  function initTripMap() {
    const el = document.getElementById('trip-map-all');
    const trip = activeTrip();
    if (!el || !trip) return;
    if (typeof L === 'undefined') {
      el.innerHTML = '<p class="map-empty">O mapa não carregou. Abra o site com internet uma vez.</p>';
      return;
    }
    const items = [];
    trip.days.forEach((d) => d.stops.forEach((s) => { if (hasCoords(s)) items.push(s); }));
    if (!items.length) {
      el.innerHTML = '<p class="map-empty">Nenhuma parada com localização ainda. Busque o endereço ao editar uma parada.</p>';
      return;
    }
    if (tripMap) { try { tripMap.remove(); } catch (e) { /* ignora */ } tripMap = null; }
    el.innerHTML = '';
    try {
      const map = L.map(el, { scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
      }).addTo(map);
      const latlngs = [];
      items.forEach((s, i) => {
        const ll = [s.lat, s.lng];
        latlngs.push(ll);
        const icon = L.divIcon({
          className: 'trip-pin-wrap',
          html: '<span class="trip-pin' + (state.done[s.id] ? ' is-done' : '') + '" style="--pin:' + catOf(s.category).color + '">' + (i + 1) + '</span>',
          iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -15]
        });
        const popup = '<div class="trip-popup"><strong>' + (i + 1) + '. ' + esc(s.title) + '</strong>' +
          (s.time ? '<span>' + esc(s.time) + '</span>' : '') +
          (s.address ? '<small>' + esc(s.address) + '</small>' : '') +
          '<a href="' + esc(mapUrl(trip, s)) + '" target="_blank" rel="noopener">Ver no Google Maps ↗</a></div>';
        L.marker(ll, { icon: icon, title: s.title }).addTo(map).bindPopup(popup);
      });
      if (latlngs.length > 1) {
        L.polyline(latlngs, { color: '#e8590c', weight: 3, opacity: .85, dashArray: '2 8', lineCap: 'round' }).addTo(map);
      }
      if (latlngs.length === 1) map.setView(latlngs[0], 14);
      else map.fitBounds(L.latLngBounds(latlngs), { padding: [30, 30], maxZoom: 15 });
      setTimeout(() => { try { map.invalidateSize(); } catch (e) { /* ignora */ } }, 80);
      addLocateControl(map);
      if (lastUserLoc) drawUserLocation(map, lastUserLoc);
      tripMap = map;
    } catch (e) {
      el.innerHTML = '<p class="map-empty">O mapa não carregou agora.</p>';
    }
  }

  function setupTripExtras() {
    applyOfflineUi();
    const card = document.getElementById('trip-map-card');
    if (!card) return;
    card.addEventListener('toggle', () => { if (card.open) initTripMap(); });
    if (card.open) setTimeout(initTripMap, 50);
  }

  /* ---------- Mapas para uso offline ---------- */
  const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const OFFLINE_MAX_TILES = 6000;
  const OFFLINE_IDLE_HINT = 'Salva as imagens do mapa de todas as cidades e paradas do roteiro. Precisa de internet agora.';
  let offline = { busy: false, done: 0, total: 0, saved: 0, failed: 0, status: '', cls: '' };

  function tileX(lng, z) {
    return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
  }

  function tileY(lat, z) {
    const r = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, z));
  }

  function addTileBox(set, z, latMin, latMax, lngMin, lngMax) {
    const maxIndex = Math.pow(2, z) - 1;
    const clamp = (n) => Math.max(0, Math.min(maxIndex, n));
    const x0 = clamp(tileX(lngMin, z));
    const x1 = clamp(tileX(lngMax, z));
    const y0 = clamp(tileY(latMax, z));
    const y1 = clamp(tileY(latMin, z));
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        set.add(TILE_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y));
      }
    }
  }

  function addTileRadius(set, lat, lng, meters, z) {
    const dLat = meters / 111320;
    const dLng = meters / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
    addTileBox(set, z, lat - dLat, lat + dLat, lng - dLng, lng + dLng);
  }

  // Monta a lista de imagens: vista geral de cada cidade (zoom 13 a 15) e detalhe a pé ao redor de cada parada (zoom 16 e 17).
  function offlineTileUrls() {
    const set = new Set();
    (state.trips || []).forEach((trip) => {
      const stops = [];
      (trip.days || []).forEach((d) => (d.stops || []).forEach((s) => { if (hasCoords(s)) stops.push(s); }));
      const used = new Array(stops.length).fill(false);
      for (let i = 0; i < stops.length; i++) {
        if (used[i]) continue;
        const queue = [i];
        used[i] = true;
        const group = [];
        while (queue.length) {
          const k = queue.pop();
          group.push(stops[k]);
          for (let j = 0; j < stops.length; j++) {
            if (!used[j] && haversineM(stops[k].lat, stops[k].lng, stops[j].lat, stops[j].lng) <= 8000) {
              used[j] = true;
              queue.push(j);
            }
          }
        }
        const lats = group.map((s) => s.lat);
        const lngs = group.map((s) => s.lng);
        const pad = 0.003;
        const latMin = Math.min.apply(null, lats) - pad;
        const latMax = Math.max.apply(null, lats) + pad;
        const lngMin = Math.min.apply(null, lngs) - pad;
        const lngMax = Math.max.apply(null, lngs) + pad;
        [13, 14, 15].forEach((z) => addTileBox(set, z, latMin, latMax, lngMin, lngMax));
      }
      stops.forEach((s) => {
        addTileRadius(set, s.lat, s.lng, 550, 16);
        addTileRadius(set, s.lat, s.lng, 300, 17);
      });
    });
    return Array.from(set);
  }

  function applyOfflineUi() {
    const btn = document.getElementById('btn-offline-maps');
    const status = document.getElementById('offline-status');
    if (!status) return;
    if (offline.busy) {
      const pct = offline.total ? Math.floor((offline.done / offline.total) * 100) : 0;
      if (btn) { btn.disabled = true; btn.textContent = '📥 Baixando… ' + pct + '%'; }
      status.textContent = 'Salvando o mapa: ' + offline.done + ' de ' + offline.total + ' imagens.';
      status.className = 'offline-status';
      return;
    }
    if (btn) { btn.disabled = false; btn.textContent = '📥 Baixar mapas para uso offline'; }
    if (!offline.status) {
      status.textContent = OFFLINE_IDLE_HINT;
      status.className = 'offline-status';
    } else {
      status.textContent = offline.status;
      status.className = 'offline-status' + (offline.cls ? ' ' + offline.cls : '');
    }
  }

  function cacheTilesWithSw(urls, onProgress) {
    return new Promise((resolve, reject) => {
      if (!('serviceWorker' in navigator)) { reject(new Error('sem service worker')); return; }
      navigator.serviceWorker.ready.then((reg) => {
        const sw = navigator.serviceWorker.controller || reg.active;
        if (!sw) { reject(new Error('sem service worker')); return; }
        const channel = new MessageChannel();
        const timer = setTimeout(() => {
          channel.port1.onmessage = null;
          reject(new Error('sem resposta do service worker'));
        }, 10000);
        channel.port1.onmessage = (event) => {
          clearTimeout(timer);
          const msg = event.data || {};
          if (msg.type === 'progress') onProgress(msg);
          else if (msg.type === 'done') { channel.port1.onmessage = null; resolve(msg); }
        };
        sw.postMessage({ type: 'cache-tiles', urls: urls }, [channel.port2]);
      }).catch(reject);
    });
  }

  async function startOfflineDownload() {
    if (offline.busy) return;
    if (navigator.onLine === false) {
      offline.status = 'Sem internet agora. Conecte-se para baixar os mapas.';
      offline.cls = 'err';
      applyOfflineUi();
      return;
    }
    if (!('serviceWorker' in navigator)) {
      offline.status = 'Este navegador não guarda os mapas para uso offline.';
      offline.cls = 'err';
      applyOfflineUi();
      return;
    }
    const urls = offlineTileUrls();
    if (!urls.length) {
      offline.status = 'Nenhuma parada com localização ainda. Busque o endereço das paradas primeiro.';
      offline.cls = 'err';
      applyOfflineUi();
      return;
    }
    if (urls.length > OFFLINE_MAX_TILES) {
      offline.status = 'O roteiro tem imagens demais para baixar de uma vez (' + urls.length + ').';
      offline.cls = 'err';
      applyOfflineUi();
      return;
    }
    offline = { busy: true, done: 0, total: urls.length, saved: 0, failed: 0, status: '', cls: '' };
    applyOfflineUi();
    toast('📥 Baixando os mapas. Pode continuar usando o app.');
    try {
      const res = await cacheTilesWithSw(urls, (msg) => {
        offline.done = msg.done || 0;
        offline.total = msg.total || urls.length;
        offline.saved = msg.saved || 0;
        offline.failed = msg.failed || 0;
        applyOfflineUi();
      });
      offline.busy = false;
      const saved = res.saved || 0;
      const failed = res.failed || 0;
      if (failed) {
        offline.status = 'Mapas salvos: ' + saved + ' imagens. ' + failed + ' falharam. Toque de novo para completar.';
        offline.cls = 'err';
        toast('📥 ' + failed + ' imagens do mapa falharam');
      } else {
        offline.status = 'Mapas salvos: ' + saved + ' imagens. Já abrem sem internet.';
        offline.cls = 'ok';
        toast('🗺️ Mapas salvos para uso offline');
      }
    } catch (err) {
      offline.busy = false;
      offline.status = 'Não consegui salvar os mapas agora. Atualize o app e tente de novo.';
      offline.cls = 'err';
      toast('📥 Não consegui salvar os mapas');
    }
    applyOfflineUi();
  }

  /* ---------- Minha localização (GPS do celular) ---------- */
  // Funciona sem internet: o GPS do celular não depende da operadora.
  let lastUserLoc = null;

  function userLocIcon() {
    return L.divIcon({
      className: 'user-loc-wrap',
      html: '<span class="user-loc-dot" aria-hidden="true"></span>',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -10]
    });
  }

  function addLocateControl(map) {
    if (typeof L === 'undefined' || typeof L.Control !== 'function') return;
    const wrap = document.createElement('div');
    wrap.className = 'leaflet-bar locate-ctl';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'locate-btn';
    btn.textContent = '📍';
    btn.title = 'Mostrar minha localização';
    btn.setAttribute('aria-label', 'Mostrar minha localização no mapa');
    wrap.appendChild(btn);
    const ctl = new L.Control({ position: 'topright' });
    ctl.onAdd = () => wrap;
    ctl.addTo(map);
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      locateOnMap(map, btn);
    });
  }

  function drawUserLocation(map, loc) {
    try {
      if (map._userMarker) map.removeLayer(map._userMarker);
      if (map._userCircle) map.removeLayer(map._userCircle);
      map._userCircle = L.circle([loc.lat, loc.lng], {
        radius: loc.acc,
        color: '#2563eb',
        weight: 1,
        fillColor: '#2563eb',
        fillOpacity: .12,
        interactive: false
      }).addTo(map);
      map._userMarker = L.marker([loc.lat, loc.lng], {
        icon: userLocIcon(),
        title: 'Minha localização',
        zIndexOffset: 1000
      }).addTo(map);
      map._userMarker.bindPopup('<div class="trip-popup"><strong>📍 Você está aqui</strong>' +
        (loc.acc > 0 ? '<small>Precisão de cerca de ' + Math.round(loc.acc) + ' m</small>' : '') + '</div>');
    } catch (e) { /* ignora */ }
  }

  function locateOnMap(map, btn) {
    if (!map) return;
    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      toast('📍 Este aparelho não deixa o app usar o GPS.');
      return;
    }
    if (map._locating) return;
    map._locating = true;
    if (btn) { btn.classList.add('is-busy'); btn.disabled = true; }
    const done = () => {
      map._locating = false;
      if (btn) { btn.classList.remove('is-busy'); btn.disabled = false; }
    };
    toast('📡 Buscando sua localização pelo GPS...');
    const onPos = (pos) => {
      done();
      const lat = Number(pos.coords.latitude);
      const lng = Number(pos.coords.longitude);
      const acc = Math.max(0, Number(pos.coords.accuracy) || 0);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      lastUserLoc = { lat: lat, lng: lng, acc: acc };
      drawUserLocation(map, lastUserLoc);
      try { map.setView([lat, lng], Math.max(map.getZoom() || 16, 16)); } catch (e) { /* ignora */ }
      toast('📍 Você está aqui' + (acc > 0 ? ' (precisão de cerca de ' + Math.round(acc) + ' m)' : ''));
    };
    const onErr = (err) => {
      done();
      let msg = 'Não consegui pegar sua localização agora. Tente de novo.';
      if (err && err.code === 1) msg = 'Permissão de localização negada. Libere a localização para o app nas configurações do navegador.';
      else if (err && err.code === 2) msg = 'Sem sinal de GPS agora. Tente perto de uma janela ou ao ar livre.';
      else if (err && err.code === 3) msg = 'O GPS demorou para responder. Tente de novo.';
      toast('📍 ' + msg);
    };
    try {
      navigator.geolocation.getCurrentPosition(onPos, onErr, { enableHighAccuracy: true, timeout: 25000, maximumAge: 30000 });
    } catch (e) {
      done();
      toast('📍 Não consegui pegar sua localização agora. Tente de novo.');
    }
  }

  /* ---------- Diário do dia ---------- */
  let diaryOwner = '';

  function dayDiaryHtml(day) {
    if (!day.diary && !filesOf('diary:' + day.id).length) return '';
    return '<div class="day-diary-view">' +
      '<p class="day-diary-label">📔 Diário</p>' +
      (day.diary ? '<p class="day-diary-text">' + esc(day.diary) + '</p>' : '') +
      attachmentsHtml('diary:' + day.id) +
    '</div>';
  }

  function openDiary(dayId) {
    const info = findDay(dayId);
    const form = $('#diary-form');
    if (!info || !form) return;
    form.reset();
    form.elements.dayId.value = dayId;
    form.elements.text.value = info.day.diary || '';
    const title = $('#diary-title');
    if (title) title.textContent = 'Diário do dia';
    const sub = $('#diary-sub');
    if (sub) sub.textContent = info.trip.title + ' · Dia ' + (info.dayIndex + 1) + ' · ' + fmtLong(info.day.date);
    diaryOwner = 'diary:' + dayId;
    renderDiaryFiles();
    const dlg = $('#diary-dialog');
    if (dlg) dlg.showModal();
    form.elements.text.focus();
  }

  function renderDiaryFiles() {
    const list = document.getElementById('diary-files-list');
    if (!list) return;
    list.innerHTML = diaryOwner ? filesListHtml(diaryOwner) : '';
  }

  /* ---------- Clima dos próximos dias (Open-Meteo) ---------- */
  const weatherCache = {};

  function weatherInfo(code) {
    const c = Number(code);
    if (c === 0) return { icon: '☀️', label: 'céu limpo' };
    if (c === 1 || c === 2) return { icon: '🌤️', label: 'poucas nuvens' };
    if (c === 3) return { icon: '☁️', label: 'nublado' };
    if (c === 45 || c === 48) return { icon: '🌫️', label: 'neblina' };
    if (c >= 51 && c <= 57) return { icon: '🌦️', label: 'garoa' };
    if (c >= 61 && c <= 67) return { icon: '🌧️', label: 'chuva' };
    if (c >= 71 && c <= 77) return { icon: '🌨️', label: 'neve' };
    if (c >= 80 && c <= 82) return { icon: '🌧️', label: 'pancadas de chuva' };
    if (c === 85 || c === 86) return { icon: '🌨️', label: 'pancadas de neve' };
    if (c >= 95) return { icon: '⛈️', label: 'trovoada' };
    return { icon: '🌡️', label: 'tempo' };
  }

  function fetchWeather(lat, lng, date) {
    const key = Number(lat).toFixed(3) + ',' + Number(lng).toFixed(3) + ',' + date;
    const hit = weatherCache[key];
    if (hit === 'failed') return Promise.resolve(null);
    if (hit && typeof hit.then === 'function') return hit;
    if (hit) return Promise.resolve(hit);
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lng +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&start_date=' + date + '&end_date=' + date;
    const request = fetch(url, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const daily = data && data.daily;
        if (!daily || !daily.time || !daily.time.length) { weatherCache[key] = 'failed'; return null; }
        const meta = weatherInfo(daily.weather_code[0]);
        const w = {
          max: daily.temperature_2m_max[0],
          min: daily.temperature_2m_min[0],
          rain: daily.precipitation_probability_max ? daily.precipitation_probability_max[0] : null,
          icon: meta.icon,
          label: meta.label
        };
        weatherCache[key] = w;
        return w;
      })
      .catch(() => { weatherCache[key] = 'failed'; return null; });
    weatherCache[key] = request;
    return request;
  }

  function weatherText(w, suffix) {
    if (!w) return '';
    return w.icon + ' ' + Math.round(w.max) + '° / ' + Math.round(w.min) + '°' + (w.rain >= 40 ? ' 💧' : '') + (suffix ? ' · ' + suffix : '');
  }

  function findWeatherAnchor(trip) {
    for (const day of trip.days || []) {
      for (const s of day.stops || []) if (hasCoords(s)) return s;
    }
    return null;
  }

  function loadWeather(trip) {
    if (!trip || navigator.onLine === false) return;
    const today = parseDate(todayISO());
    trip.days.forEach((day) => {
      const diff = Math.round((parseDate(day.date) - today) / 86400000);
      if (diff < 0 || diff > 15) return;
      const anchor = day.stops.find((s) => hasCoords(s));
      if (!anchor) return;
      fetchWeather(anchor.lat, anchor.lng, day.date).then((w) => {
        if (!w) return;
        const el = document.querySelector('[data-weather-day="' + day.id + '"]');
        if (!el) return;
        el.textContent = weatherText(w);
        el.title = 'Previsão para ' + fmtLong(day.date) + ': ' + w.label + (w.rain != null ? ', chance de chuva ' + w.rain + '%' : '');
        el.hidden = false;
      });
    });
  }

  // Clima no topo da viagem: a previsão do próximo dia da viagem ou, quando ainda falta muito, o tempo de hoje no destino.
  function loadHeroWeather(trip) {
    const el = document.getElementById('hero-weather');
    if (!el || !trip) return;
    el.hidden = true;
    el.textContent = '';
    if (navigator.onLine === false) return;
    const anchor = findWeatherAnchor(trip);
    if (!anchor) return;
    const today = parseDate(todayISO());
    let next = null;
    trip.days.forEach((day) => {
      const diff = Math.round((parseDate(day.date) - today) / 86400000);
      if (diff < 0 || diff > 15) return;
      if (!next || diff < next.diff) next = { day: day, diff: diff };
    });
    if (next) {
      fetchWeather(anchor.lat, anchor.lng, next.day.date).then((w) => {
        if (!w || !el.isConnected) return;
        el.textContent = weatherText(w, fmtDayMonth(next.day.date) + ' · previsão');
        el.title = 'Previsão para ' + fmtLong(next.day.date) + ': ' + w.label;
        el.hidden = false;
      });
    } else {
      fetchWeather(anchor.lat, anchor.lng, todayISO()).then((w) => {
        if (!w || !el.isConnected) return;
        el.textContent = weatherText(w, 'hoje em ' + trip.title);
        el.title = 'Previsão de hoje em ' + trip.title + '. A previsão do dia da viagem aparece 16 dias antes.';
        el.hidden = false;
      });
    }
  }

  function renderDays() {
    const wrap = $('#days');
    const trip = activeTrip();
    if (!wrap || !trip) return;

    destroyMaps();

    const q = state.query.trim();
    const nq = norm(q);
    const cf = catFilter;
    const filtering = !!nq || !!cf;
    const tm = travelMode();
    const nextStopId = tm && tm.next ? tm.next.stop.id : '';
    let shown = 0;
    const mapSpecs = [];

    const html = trip.days.map((day, di) => {
      const isToday = !!(tm && day.date === tm.today);
      const stops = day.stops
        .map((s, idx) => ({ s, idx }))
        .filter(({ s }) => (!cf || (CATEGORIES[s.category] ? s.category : 'other') === cf) &&
          (!nq || norm([s.title, s.address, s.note, s.hours, s.price, s.phone, catOf(s.category).label].join(' ')).includes(nq)));
      shown += stops.length;
      if (filtering && !stops.length) return '';

      const count = stops.length;
      const cost = dayCost(day);
      const hasDiary = !!(day.diary || filesOf('diary:' + day.id).length);
      const num = String(di + 1).padStart(2, '0');
      const located = stops.filter(({ s }) => hasCoords(s)).map(({ s, idx }) => ({ stop: s, num: idx + 1 }));
      let mapHtml = '';
      if (located.length) {
        const mapId = 'map-' + day.id;
        const missing = count - located.length;
        mapSpecs.push({ id: mapId, trip: trip, stops: located });
        mapHtml = '<div class="day-map-wrap">' +
          '<div class="day-map" id="' + esc(mapId) + '" role="region" aria-label="Mapa das paradas do dia ' + (di + 1) + '"></div>' +
          '<div class="map-bar">' +
            '<span class="map-hint">Toque em um marcador para ver a parada.' +
              (missing > 0 ? ' ' + missing + (missing === 1 ? ' parada sem localização não aparece no mapa.' : ' paradas sem localização não aparecem no mapa.') : '') +
            '</span>' +
            routeButtonsHtml(located.map((item) => item.stop)) +
          '</div>' +
          legsHtml(located) +
        '</div>';
      }
      return '<section class="day' + (isToday ? ' is-today' : '') + '" id="day-' + esc(day.id) + '">' +
        '<header class="day-head">' +
          '<div class="day-title"><span class="day-num" aria-hidden="true">' + num + '</span><h3>' + esc(fmtLong(day.date)) + '</h3>' +
            (isToday ? '<span class="today-tag">Hoje</span>' : '') +
            '<span class="day-weather" data-weather-day="' + esc(day.id) + '" hidden></span></div>' +
          '<div class="day-tools">' +
            '<span class="day-count">' + count + (count === 1 ? ' parada' : ' paradas') + '</span>' +
            (cost > 0 ? '<span class="day-cost">' + fmtMoney(cost) + '</span>' : '') +
            '<button type="button" class="btn btn-small btn-ghost day-diary-btn' + (hasDiary ? ' has-diary' : '') + '" data-act="diary" data-day="' + esc(day.id) + '" title="Diário do dia">📔 Diário</button>' +
            '<button type="button" class="btn btn-small btn-primary" data-act="add-stop" data-day="' + esc(day.id) + '">+ Parada</button>' +
            (day.stops.length === 0 && !filtering
              ? '<button type="button" class="btn btn-small btn-ghost" data-act="del-day" data-day="' + esc(day.id) + '" title="Remover dia vazio">Remover dia</button>'
              : '') +
          '</div>' +
        '</header>' +
        mapHtml +
        '<div class="stops' + (filtering ? ' no-anim' : '') + '">' +
          (count
            ? stops.map(({ s, idx }) => stopCard(trip, day, s, idx, day.stops.length, filtering ? 0 : idx, filtering ? '' : nextStopId)).join('')
            : '<p class="day-empty">Nenhuma parada neste dia. Use “+ Parada” para adicionar.</p>') +
        '</div>' +
        dayDiaryHtml(day) +
      '</section>';
    }).join('');

    let info = '';
    if (filtering) {
      const bits = [];
      if (cf) bits.push(catOf(cf).icon + ' ' + catOf(cf).label);
      if (nq) bits.push('“' + esc(q) + '”');
      info = '<p class="search-info">🔎 ' + shown + (shown === 1 ? ' parada' : ' paradas') + ' · ' + bits.join(' · ') + '</p>';
    }
    revokePhotoUrls('day');
    wrap.innerHTML = info + (html || '<p class="empty">Nenhuma parada encontrada.</p>');
    loadPhotoThumbs(wrap, 'day');
    updateScrollEffects();
    setTimeout(() => initMaps(mapSpecs), 0);
    loadWeather(trip);
  }

  function stopCard(trip, day, stop, idx, total, animIndex, nextId) {
    const cat = catOf(stop.category);
    const done = !!state.done[stop.id];
    const skipped = !done && !!state.skipped[stop.id];
    const isNext = !done && !skipped && !!nextId && stop.id === nextId;
    return '<article class="stop' + (done ? ' done' : '') + (skipped ? ' is-skipped' : '') + (isNext ? ' is-next' : '') + '" style="--cat:' + cat.color + ';--i:' + animIndex + '" data-stop="' + esc(stop.id) + '">' +
      '<label class="stop-check" title="Marcar como concluída">' +
        '<input type="checkbox" data-act="toggle-done" data-stop="' + esc(stop.id) + '"' + (done ? ' checked' : '') + ' aria-label="Concluir ' + esc(stop.title) + '">' +
      '</label>' +
      '<div class="stop-time">' + (stop.time ? esc(stop.time) : '<span class="no-time">—</span>') + '</div>' +
      '<div class="stop-main">' +
        (isNext ? '<span class="next-tag">Próxima parada</span>' : '') +
        (skipped ? '<span class="skip-tag">Pulada</span>' : '') +
        '<span class="chip"><span aria-hidden="true">' + cat.icon + '</span>' + esc(cat.label) + '</span>' +
        '<h4>' + esc(stop.title) + '</h4>' +
        (stop.address ? '<p class="stop-address">📍 ' + esc(stop.address) + '</p>' : '') +
        stopFactsHtml(stop) +
        stopLinksHtml(stop) +
        (stop.note ? '<p class="stop-note">' + esc(stop.note) + '</p>' : '') +
        attachmentsHtml(stop.id) +
        stopPhotosHtml(stop.id) +
      '</div>' +
      '<div class="stop-actions">' +
        '<a class="icon-btn icon-go" href="' + esc(directionsUrl(trip, stop)) + '" target="_blank" rel="noopener" title="Ir até aqui a partir de onde você está" aria-label="Ir até aqui">🧭</a>' +
        '<a class="icon-btn" href="' + esc(mapUrl(trip, stop)) + '" target="_blank" rel="noopener" title="Abrir no Google Maps" aria-label="Abrir no Google Maps">🗺️</a>' +
        (skipped ? '<button type="button" class="icon-btn" data-act="unskip" data-stop="' + esc(stop.id) + '" title="Retomar parada" aria-label="Retomar ' + esc(stop.title) + '">↩</button>' : '') +
        '<button type="button" class="icon-btn" data-act="up" data-day="' + esc(day.id) + '" data-idx="' + idx + '" title="Mover para cima" aria-label="Mover para cima"' + (idx === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button type="button" class="icon-btn" data-act="down" data-day="' + esc(day.id) + '" data-idx="' + idx + '" title="Mover para baixo" aria-label="Mover para baixo"' + (idx === total - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button type="button" class="icon-btn" data-act="edit" data-stop="' + esc(stop.id) + '" title="Editar" aria-label="Editar ' + esc(stop.title) + '">✏️</button>' +
        '<button type="button" class="icon-btn danger" data-act="del-stop" data-stop="' + esc(stop.id) + '" title="Remover" aria-label="Remover ' + esc(stop.title) + '">🗑️</button>' +
      '</div>' +
    '</article>';
  }

  /* ---------- Efeitos de rolagem: paralaxe e destaque do dia ---------- */
  function updateScrollEffects() {
    const hero = $('.trip-hero');
    const art = hero && $('.hero-art', hero);
    if (hero && art) {
      const r = hero.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) {
        const y = Math.max(-36, Math.min(36, -r.top * 0.12));
        art.style.transform = 'translate3d(0,' + y.toFixed(1) + 'px,0) scale(1.12)';
      }
    }

    const pills = document.querySelectorAll('.day-pill');
    if (!pills.length) return;
    const sections = document.querySelectorAll('#days .day');
    let currentId = null;
    sections.forEach((sec) => {
      if (sec.getBoundingClientRect().top <= 150) currentId = sec.id;
    });
    if (!currentId && sections.length) currentId = sections[0].id;
    pills.forEach((p) => {
      p.classList.toggle('active', p.getAttribute('href') === '#' + currentId);
    });
  }

  window.addEventListener('scroll', updateScrollEffects, { passive: true });
  window.addEventListener('resize', updateScrollEffects);

  /* ---------- Localização no mapa ---------- */
  let geoState = null;
  let geoCache = null;

  function readGeoCache() {
    if (geoCache) return geoCache;
    geoCache = {};
    try {
      const raw = localStorage.getItem(GEO_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') geoCache = parsed;
      }
    } catch (e) { /* ignora */ }
    return geoCache;
  }

  function writeGeoCache(key, value) {
    const cache = readGeoCache();
    cache[key] = value;
    const keys = Object.keys(cache);
    if (keys.length > 150) {
      keys.slice(0, keys.length - 150).forEach((k) => { delete cache[k]; });
    }
    try { localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache)); } catch (e) { /* ignora */ }
  }

  function geoQueryText(address, title, tripTitle) {
    const base = String(address || '').trim() || String(title || '').trim();
    if (!base) return '';
    const trip = String(tripTitle || '').trim();
    if (!trip || norm(base).includes(norm(trip))) return base;
    return base + ', ' + trip;
  }

  function geocode(query) {
    const key = norm(query).replace(/\s+/g, ' ').trim();
    if (!key) return Promise.resolve(null);
    const cache = readGeoCache();
    if (Object.prototype.hasOwnProperty.call(cache, key)) {
      const c = cache[key];
      if (c && c.none) return Promise.resolve(null);
      if (c && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng))) {
        return Promise.resolve({ lat: Number(c.lat), lng: Number(c.lng), label: c.label || '' });
      }
    }
    const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=0&accept-language=pt-BR&q=' + encodeURIComponent(query);
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignora */ } }, 10000) : null;
    return fetch(url, { headers: { 'Accept': 'application/json' }, signal: ctrl ? ctrl.signal : undefined })
      .then((res) => {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then((list) => {
        if (timer) clearTimeout(timer);
        const first = Array.isArray(list) && list[0] ? list[0] : null;
        const lat = first ? Number(first.lat) : NaN;
        const lng = first ? Number(first.lon) : NaN;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          writeGeoCache(key, { none: true });
          return null;
        }
        const label = String(first.display_name || '').split(',').slice(0, 2).join(',');
        const found = { lat: lat, lng: lng, label: label };
        writeGeoCache(key, found);
        return found;
      }, (err) => {
        if (timer) clearTimeout(timer);
        throw err;
      });
  }

  // Centro das cidades do roteiro, para abrir o mapa e marcar um ponto à mão quando a busca não encontra.
  function geoCityCenter() {
    const t = norm((geoState && geoState.tripTitle) || '');
    if (t.includes('paris')) return { lat: 48.8566, lng: 2.3522 };
    if (t.includes('interlaken')) return { lat: 46.6863, lng: 7.8632 };
    if (t.includes('floren')) return { lat: 43.7696, lng: 11.2558 };
    if (t.includes('roma')) return { lat: 41.9028, lng: 12.4964 };
    return null;
  }

  function destroyGeoMap() {
    if (geoState && geoState.map) {
      try { geoState.map.remove(); } catch (e) { /* ignora */ }
      geoState.map = null;
      geoState.marker = null;
    }
  }

  function setGeoStatus(text, cls) {
    const el = $('#geo-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'geo-status' + (cls ? ' ' + cls : '');
  }

  function showGeoMap(lat, lng, opts) {
    const wrap = $('#geo-map-wrap');
    if (!wrap || !geoState) return;
    if (typeof window.L === 'undefined') {
      setGeoStatus('O mapa não carregou. Tente de novo.', 'err');
      return;
    }
    wrap.hidden = false;
    const withMarker = !(opts && opts.noMarker);
    const zoom = (opts && opts.zoom) || 16;
    setTimeout(() => {
      if (!geoState) return;
      const el = $('#geo-map');
      if (!el) return;
      try {
        if (!geoState.map) {
          geoState.map = L.map(el, { scrollWheelZoom: false });
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
          }).addTo(geoState.map);
          geoState.map.on('click', (e) => { markGeoPoint(e.latlng.lat, e.latlng.lng); });
        }
        geoState.map.setView([lat, lng], zoom);
        if (withMarker) {
          if (!geoState.marker) {
            const icon = L.divIcon({
              className: 'geo-pin-wrap',
              html: '<span class="geo-pin" aria-hidden="true">📍</span>',
              iconSize: [34, 34],
              iconAnchor: [17, 31]
            });
            geoState.marker = L.marker([lat, lng], { draggable: true, icon: icon, keyboard: false }).addTo(geoState.map);
            geoState.marker.on('dragend', () => {
              if (!geoState || !geoState.marker) return;
              const p = geoState.marker.getLatLng();
              markGeoPoint(p.lat, p.lng);
            });
          } else {
            geoState.marker.setLatLng([lat, lng]);
          }
        }
        setTimeout(() => { try { geoState.map.invalidateSize(); } catch (e) { /* ignora */ } }, 60);
      } catch (e) {
        wrap.hidden = true;
        setGeoStatus('Não consegui abrir o mapa agora.', 'err');
      }
    }, 30);
  }

  function markGeoPoint(lat, lng) {
    if (!geoState) return;
    geoState.lat = Number(lat);
    geoState.lng = Number(lng);
    geoState.touched = true;
    const addrEl = $('#stop-form') ? $('#stop-form').elements.address : null;
    geoState.pointAddress = addrEl ? addrEl.value.trim() : '';
    if (geoState.marker) {
      try { geoState.marker.setLatLng([geoState.lat, geoState.lng]); } catch (e) { /* ignora */ }
    }
    setGeoStatus('Ponto ajustado no mapa. Salve para guardar.', 'ok');
  }

  async function geoSearchInDialog() {
    if (!geoState || geoState.searching) return;
    const form = $('#stop-form');
    const address = form.elements.address.value.trim();
    const title = form.elements.title.value.trim();
    const query = geoQueryText(address, title, geoState.tripTitle);
    if (!query) {
      setGeoStatus('Informe um endereço ou título primeiro.', 'err');
      return;
    }
    if (navigator.onLine === false) {
      setGeoStatus('Sem conexão para buscar o endereço.', 'err');
      return;
    }
    const btn = $('#btn-geo');
    geoState.searching = true;
    if (btn) btn.disabled = true;
    setGeoStatus('Buscando endereço...');
    try {
      const found = await geocode(query);
      if (!geoState) return;
      if (!found) {
        const home = geoCityCenter();
        if (home) {
          geoState.lat = null;
          geoState.lng = null;
          geoState.touched = true;
          geoState.pointAddress = address;
          showGeoMap(home.lat, home.lng, { zoom: 12, noMarker: true });
          setGeoStatus('Não encontrei o endereço. Toque no mapa para marcar o ponto.', 'err');
        } else {
          setGeoStatus('Não encontrei esse endereço. Tente incluir a cidade ou o país.', 'err');
        }
        return;
      }
      geoState.lat = found.lat;
      geoState.lng = found.lng;
      geoState.touched = true;
      geoState.pointAddress = address;
      showGeoMap(found.lat, found.lng, { zoom: 16 });
      setGeoStatus('Encontrado: ' + (found.label || 'endereço') + '.', 'ok');
    } catch (e) {
      if (!geoState) return;
      setGeoStatus(navigator.onLine === false ? 'Sem conexão para buscar o endereço.' : 'Não consegui buscar agora. Tente de novo.', 'err');
    } finally {
      if (geoState) geoState.searching = false;
      if (btn) btn.disabled = false;
    }
  }

  function resetGeoForDialog(tripTitle, stop) {
    destroyGeoMap();
    geoState = { tripTitle: tripTitle || '', lat: null, lng: null, pointAddress: '', touched: false, searching: false, map: null, marker: null };
    const wrap = $('#geo-map-wrap');
    if (wrap) wrap.hidden = true;
    setGeoStatus('');
    if (stop && hasCoords(stop)) {
      geoState.lat = Number(stop.lat);
      geoState.lng = Number(stop.lng);
      geoState.pointAddress = String(stop.address || '').trim();
      showGeoMap(geoState.lat, geoState.lng, { zoom: 16 });
      setGeoStatus('Ponto atual no mapa.', '');
    }
  }

  async function autoLocateStop(trip, stopId, address) {
    if (!address || navigator.onLine === false) return;
    const query = geoQueryText(address, '', trip && trip.title ? trip.title : '');
    if (!query) return;
    let found = null;
    try {
      found = await geocode(query);
    } catch (e) {
      return;
    }
    const cur = findStop(stopId);
    if (!cur) return;
    if (String(cur.stop.address || '').trim() !== String(address).trim()) return;
    if (hasCoords(cur.stop)) return;
    if (!found) {
      toast('📍 Não encontrei “' + address + '” no mapa');
      return;
    }
    pushUndo('Localização de ' + cur.stop.title);
    cur.stop.lat = found.lat;
    cur.stop.lng = found.lng;
    cur.stop.updatedAt = Date.now();
    saveState();
    render();
    toast('📍 ' + cur.stop.title + ' apareceu no mapa');
  }

  /* ---------- Diálogo de parada ---------- */
  function openStopDialog(dayId, stopId) {
    const info = findDay(dayId);
    if (!info) return;
    const form = $('#stop-form');
    form.reset();
    form.elements.dayId.value = dayId;
    form.elements.stopId.value = stopId || '';
    $('#stop-dialog-title').textContent = stopId ? 'Editar parada' : 'Adicionar parada';
    $('#stop-dialog-sub').textContent = info.trip.title + ' · Dia ' + (info.dayIndex + 1) + ' · ' + fmtLong(info.day.date);

    let editingStop = null;
    if (stopId) {
      const found = findStop(stopId);
      if (found) {
        const s = found.stop;
        editingStop = s;
        form.elements.title.value = s.title || '';
        form.elements.category.value = CATEGORIES[s.category] ? s.category : 'other';
        form.elements.time.value = s.time || '';
        form.elements.address.value = s.address || '';
        form.elements.hours.value = s.hours || '';
        form.elements.price.value = s.price || '';
        form.elements.cost.value = (typeof s.cost === 'number' && s.cost > 0) ? String(s.cost).replace('.', ',') : '';
        form.elements.duration.value = s.duration || '';
        form.elements.phone.value = s.phone || '';
        form.elements.booking.value = s.booking || '';
        form.elements.note.value = s.note || '';
      }
    } else {
      form.elements.category.value = 'landmark';
    }

    stopFilesOwner = stopId || '';
    const btnAttach = $('#btn-attach');
    const hintNew = $('#attach-new-hint');
    if (btnAttach) btnAttach.hidden = !stopId;
    if (hintNew) hintNew.hidden = !!stopId;
    renderStopFiles();
    const photoBtns = document.getElementById('stop-photo-buttons');
    const photoHint = document.getElementById('photos-new-hint');
    if (photoBtns) photoBtns.hidden = !stopId;
    if (photoHint) photoHint.hidden = !!stopId;
    renderStopPhotos();

    $('#stop-dialog').showModal();
    resetGeoForDialog(info.trip.title, editingStop);
    form.elements.title.focus();
  }

  /* ---------- Eventos: paradas, dias, abas ---------- */
  const app = $('#app');

  app.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (btn) {
      const act = btn.dataset.act;

      if (act === 'offline-maps') {
        startOfflineDownload();
        return;
      }

      if (act === 'list-toggle') {
        const trip = activeTrip();
        const item = trip && Array.isArray(trip.list) ? trip.list.find((i) => i.id === btn.dataset.id) : null;
        if (!item) return;
        pushUndo('Lista da viagem');
        item.done = !!btn.checked;
        const li = btn.closest('.list-item');
        if (li) li.classList.toggle('done', item.done);
        refreshListCount();
        saveState();
        return;
      }

      if (act === 'list-del') {
        const trip = activeTrip();
        if (!trip || !Array.isArray(trip.list)) return;
        const idx = trip.list.findIndex((i) => i.id === btn.dataset.id);
        if (idx === -1) return;
        pushUndo('Remover item da lista');
        trip.list.splice(idx, 1);
        saveState();
        const box = $('#trip-list-box');
        if (box) box.innerHTML = listContentHtml(trip);
        refreshListCount();
        return;
      }

      if (act === 'diary') {
        openDiary(btn.dataset.day);
        return;
      }

      if (act === 'toggle-done') {
        const id = btn.dataset.stop;
        const found = findStop(id);
        if (!found) return;
        const checked = btn.checked;
        const wasSkipped = !!state.skipped[id];
        pushUndo(checked ? 'Marcar parada como concluída' : 'Desmarcar parada');
        if (checked) { state.done[id] = true; delete state.skipped[id]; } else delete state.done[id];
        const card = btn.closest('.stop');
        if (card) {
          card.classList.toggle('done', checked);
          if (wasSkipped) {
            card.classList.remove('is-skipped');
            const tag = card.querySelector('.skip-tag');
            if (tag) tag.remove();
            const unskip = card.querySelector('[data-act="unskip"]');
            if (unskip) unskip.remove();
          }
        }
        saveState();
        if (checked) {
          burst(btn.closest('.stop-check'));
          const dayDone = found.day.stops.length > 0 && found.day.stops.every((s) => state.done[s.id]);
          const trip = activeTrip();
          const st = trip ? tripStats(trip) : null;
          if (st && st.total > 0 && st.done === st.total) {
            confetti();
            toast('🎉 Viagem 100% concluída! Aproveite!');
          } else if (dayDone) {
            toast('✅ Dia concluído! Parabéns!');
          }
        }
        updateStats();
        return;
      }

      if (act === 'done-next') {
        const id = btn.dataset.stop;
        const found = findStop(id);
        if (!found || state.done[id]) return;
        pushUndo('Concluir ' + found.stop.title);
        state.done[id] = true;
        delete state.skipped[id];
        saveState();
        const trip = activeTrip();
        const st = trip ? tripStats(trip) : null;
        if (st && st.total > 0 && st.done === st.total) {
          confetti();
          toast('🎉 Viagem 100% concluída! Aproveite!');
        } else {
          const dayDone = found.day.stops.length > 0 && found.day.stops.every((s) => state.done[s.id]);
          toast(dayDone ? '✅ Dia concluído! Parabéns!' : '✅ ' + found.stop.title + ' concluída!');
        }
        render();
        return;
      }

      if (act === 'skip-next') {
        const id = btn.dataset.stop;
        const found = findStop(id);
        if (!found || state.done[id]) return;
        pushUndo('Pular ' + found.stop.title);
        state.skipped[id] = true;
        delete state.done[id];
        saveState();
        render();
        toast('⏭ ' + found.stop.title + ' pulada');
        return;
      }

      if (act === 'unskip') {
        const id = btn.dataset.stop;
        const found = findStop(id);
        if (!found) return;
        pushUndo('Retomar ' + found.stop.title);
        delete state.skipped[id];
        saveState();
        render();
        toast('↩ ' + found.stop.title + ' de volta ao roteiro');
        return;
      }

      if (act === 'postpone-next') {
        openPostpone(btn.dataset.stop);
        return;
      }

      if (act === 'today-day') {
        const tm = travelMode();
        const entry = tm ? (tm.todayDay || (tm.next ? tm.next.day : null)) : null;
        const sec = entry ? document.getElementById('day-' + entry.id) : null;
        if (sec) sec.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        return;
      }

      if (act === 'goto-next') {
        const id = btn.dataset.stop;
        if (id) {
          const card = document.querySelector('.stop[data-stop="' + id + '"]');
          if (card) {
            card.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
            card.classList.remove('flash');
            void card.offsetWidth;
            card.classList.add('flash');
            setTimeout(() => card.classList.remove('flash'), 1000);
          }
        }
        return;
      }

      if (act === 'add-stop') {
        openStopDialog(btn.dataset.day, null);
        return;
      }

      if (act === 'edit') {
        const found = findStop(btn.dataset.stop);
        if (found) openStopDialog(found.day.id, btn.dataset.stop);
        return;
      }

      if (act === 'del-stop') {
        const found = findStop(btn.dataset.stop);
        if (!found) return;
        if (!window.confirm('Remover a parada “' + found.stop.title + '”?')) return;
        pushUndo('Remover ' + found.stop.title);
        found.day.stops.splice(found.index, 1);
        delete state.done[found.stop.id];
        delete state.skipped[found.stop.id];
        saveState();
        render();
        toast('Parada removida');
        return;
      }

      if (act === 'up' || act === 'down') {
        const info = findDay(btn.dataset.day);
        if (!info) return;
        const i = Number(btn.dataset.idx);
        const j = act === 'up' ? i - 1 : i + 1;
        const stops = info.day.stops;
        if (j < 0 || j >= stops.length) return;
        pushUndo('Mover ' + stops[i].title);
        const tmp = stops[i];
        stops[i] = stops[j];
        stops[j] = tmp;
        saveState();
        renderDays();
        return;
      }

      if (act === 'add-day') {
        const trip = activeTrip();
        if (!trip) return;
        let nextDate;
        if (trip.days.length) {
          const lastDate = parseDate(trip.days[trip.days.length - 1].date);
          lastDate.setDate(lastDate.getDate() + 1);
          nextDate = toISO(lastDate);
        } else {
          nextDate = trip.startDate || toISO(new Date());
        }
        pushUndo('Adicionar dia');
        const newDay = { id: uid(), date: nextDate, stops: [] };
        trip.days.push(newDay);
        if (nextDate > trip.endDate) trip.endDate = nextDate;
        saveState();
        state.query = '';
        render();
        const sec = document.getElementById('day-' + newDay.id);
        if (sec) sec.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        toast('Novo dia adicionado');
        return;
      }

      if (act === 'del-day') {
        const info = findDay(btn.dataset.day);
        if (!info) return;
        if (info.day.stops.length) return;
        if (!window.confirm('Remover este dia vazio?')) return;
        pushUndo('Remover dia');
        info.trip.days.splice(info.dayIndex, 1);
        saveState();
        render();
        toast('Dia removido');
        return;
      }
    }
  });

  $('#trip-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.trip-tab');
    if (!tab) return;
    state.activeTripId = tab.dataset.trip;
    state.query = '';
    catFilter = '';
    saveState(false);
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  });

  app.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'search-input') {
      state.query = e.target.value;
      renderDays();
    }
  });

  app.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'cat-filter') {
      catFilter = e.target.value;
      renderDays();
    }
  });

  app.addEventListener('submit', (e) => {
    const form = e.target;
    if (!form || !form.matches('[data-list-add]')) return;
    e.preventDefault();
    const trip = activeTrip();
    if (!trip) return;
    const input = form.elements.item;
    const text = String((input && input.value) || '').trim().slice(0, 120);
    if (!text) { if (input) input.focus(); return; }
    pushUndo('Lista da viagem: ' + text);
    if (!Array.isArray(trip.list)) trip.list = [];
    trip.list.push({ id: uid(), text: text, done: false });
    saveState();
    const box = $('#trip-list-box');
    if (box) box.innerHTML = listContentHtml(trip);
    refreshListCount();
    const again = $('#trip-list-box input[name="item"]');
    if (again) again.focus();
  });

  /* ---------- Ligação dos diálogos ---------- */
  const catSelect = $('#stop-form').elements.category;
  Object.keys(CATEGORIES).forEach((key) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = CATEGORIES[key].icon + ' ' + CATEGORIES[key].label;
    catSelect.appendChild(opt);
  });

  document.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close]');
    if (closeBtn) {
      const dlg = closeBtn.closest('dialog');
      if (dlg) dlg.close();
    }
  });

  $('#btn-geo').addEventListener('click', geoSearchInDialog);
  $('#stop-dialog').addEventListener('close', () => {
    destroyGeoMap();
    geoState = null;
    const wrap = $('#geo-map-wrap');
    if (wrap) wrap.hidden = true;
    setGeoStatus('');
    revokePhotoUrls('dialog');
  });

  $('#stop-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    if (!title) {
      form.elements.title.focus();
      return;
    }
    const dayId = String(fd.get('dayId') || '');
    const stopId = String(fd.get('stopId') || '');
    const info = findDay(dayId);
    if (!info) {
      $('#stop-dialog').close();
      return;
    }
    const data = {
      title: title,
      category: CATEGORIES[fd.get('category')] ? String(fd.get('category')) : 'other',
      time: String(fd.get('time') || ''),
      address: String(fd.get('address') || '').trim(),
      hours: String(fd.get('hours') || '').trim().slice(0, 80),
      price: String(fd.get('price') || '').trim().slice(0, 40),
      cost: parseCost(fd.get('cost')),
      duration: String(fd.get('duration') || '').trim().slice(0, 40),
      phone: String(fd.get('phone') || '').trim().slice(0, 40),
      booking: safeHttpUrl(fd.get('booking') || ''),
      note: String(fd.get('note') || '').trim()
    };

    // Usa o ponto do mini-mapa só se o endereço não mudou depois de escolhido.
    const geo = geoState;
    const pointOk = geo && typeof geo.lat === 'number' && typeof geo.lng === 'number' && data.address === geo.pointAddress;
    const point = pointOk ? { lat: geo.lat, lng: geo.lng } : { lat: null, lng: null };
    let savedStopId = stopId;
    let needLocate = false;

    if (stopId) {
      const found = findStop(stopId);
      if (found) {
        pushUndo('Editar parada');
        Object.assign(found.stop, data);
        found.stop.lat = point.lat;
        found.stop.lng = point.lng;
        found.stop.updatedAt = Date.now();
        needLocate = point.lat === null && !!data.address;
      }
      toast('Parada atualizada ✏️');
    } else {
      savedStopId = uid();
      pushUndo('Adicionar parada');
      info.day.stops.push(Object.assign({ id: savedStopId, lat: point.lat, lng: point.lng, updatedAt: Date.now() }, data));
      needLocate = point.lat === null && !!data.address;
      toast('Parada adicionada 📍');
    }

    saveState();
    $('#stop-dialog').close();
    render();
    if (needLocate && savedStopId) autoLocateStop(info.trip, savedStopId, data.address);
  });

  $('#trip-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    const start = String(fd.get('startDate') || '');
    const end = String(fd.get('endDate') || '');
    const errEl = $('#trip-date-error');
    errEl.textContent = '';

    if (!title) { form.elements.title.focus(); return; }
    if (!start || !end) { errEl.textContent = 'Informe as duas datas.'; return; }
    if (end < start) { errEl.textContent = 'A data de fim deve ser igual ou depois da data de início.'; return; }

    const startD = parseDate(start);
    const endD = parseDate(end);
    const days = [];
    const cur = new Date(startD);
    let guard = 0;
    while (cur <= endD && guard < 90) {
      days.push({ id: uid(), date: toISO(cur), stops: [] });
      cur.setDate(cur.getDate() + 1);
      guard++;
    }

    const trip = { id: uid(), title: title, startDate: start, endDate: end, cover: '', days: days };
    pushUndo('Criar viagem');
    state.trips.push(trip);
    state.activeTripId = trip.id;
    state.query = '';
    saveState();
    $('#trip-dialog').close();
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
    toast('Viagem criada ✈️');
  });

  /* ---------- Ações do topo ---------- */
  $('#btn-theme').addEventListener('click', toggleTheme);
  $('#btn-undo').addEventListener('click', doUndo);
  $('#btn-redo').addEventListener('click', doRedo);

  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const t = e.target;
    const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    const key = String(e.key || '').toLowerCase();
    if (key === 'z' && !e.shiftKey) {
      if (undoStack.length) { e.preventDefault(); doUndo(); }
    } else if ((key === 'z' && e.shiftKey) || key === 'y') {
      if (redoStack.length) { e.preventDefault(); doRedo(); }
    }
  });

  $('#btn-add-trip').addEventListener('click', () => {
    const form = $('#trip-form');
    form.reset();
    $('#trip-date-error').textContent = '';
    $('#trip-dialog').showModal();
    form.elements.title.focus();
  });

  function exportData() {
    const payload = {
      app: 'roteiro-viagem',
      version: 2,
      exportedAt: new Date().toISOString(),
      trips: state.trips,
      done: state.done,
      skipped: state.skipped
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'roteiro-viagem.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Arquivo exportado ⬇️');
  }

  $('#btn-export').addEventListener('click', exportData);

  $('#btn-reset').addEventListener('click', () => {
    if (!window.confirm('Restaurar o roteiro original? As alterações feitas neste navegador serão apagadas.')) return;
    pushUndo('Restaurar roteiro original');
    const fresh = defaultState();
    state.trips = fresh.trips;
    state.done = fresh.done;
    state.skipped = fresh.skipped;
    state.activeTripId = fresh.activeTripId;
    state.query = '';
    catFilter = '';
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
    toast('Roteiro original restaurado');
  });

  /* ---------- Sincronização entre aparelhos ---------- */
  function fmtClock(ts) {
    const d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function generateSyncCode() {
    const bytes = new Uint8Array(20);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += SYNC_ALPHABET[bytes[i] % SYNC_ALPHABET.length];
    return out;
  }

  function parseCodeInput(value) {
    return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 64);
  }

  function formatCode(code) {
    return String(code || '').replace(/(.{4})/g, '$1 ').trim();
  }

  function syncLink() {
    return location.origin + location.pathname + '?sync=' + sync.code;
  }

  let device = null;

  function autoDeviceName() {
    const ua = navigator.userAgent || '';
    const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iPhone/iPad' : /Windows/i.test(ua) ? 'Windows' : /Macintosh|Mac OS X/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : '';
    const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /CriOS\//.test(ua) ? 'Safari' : /Safari\//.test(ua) ? 'Safari' : '';
    if (br && os) return br + ' no ' + os;
    if (os) return 'Aparelho ' + os;
    return 'Este aparelho';
  }

  function loadDevice() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null'); } catch (e) { d = null; }
    if (!d || typeof d !== 'object') d = {};
    if (!d.id) d.id = uid();
    if (!d.name || typeof d.name !== 'string') d.name = autoDeviceName();
    device = { id: String(d.id), name: String(d.name).slice(0, 40) };
    try { localStorage.setItem(DEVICE_KEY, JSON.stringify(device)); } catch (e) { /* ignora */ }
    return device;
  }

  function saveDeviceName(name) {
    const clean = String(name || '').trim().slice(0, 40);
    if (!clean || !device) return;
    device.name = clean;
    try { localStorage.setItem(DEVICE_KEY, JSON.stringify(device)); } catch (e) { /* ignora */ }
  }

  function fmtWhen(ts) {
    const t = Number(ts) || 0;
    if (!t) return '';
    const d = new Date(t);
    if (isNaN(d.getTime())) return '';
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' ' + fmtClock(t);
  }

  function loadSyncConfig() {
    try {
      const raw = localStorage.getItem(SYNC_KEY);
      if (raw) {
        const cfg = JSON.parse(raw);
        if (cfg && typeof cfg.code === 'string' && /^[A-Z0-9_-]{16,64}$/.test(cfg.code)) {
          sync.code = cfg.code;
          sync.lastSyncAt = Number(cfg.lastSyncAt) || 0;
          sync.lastDoc = cfg.lastDoc && typeof cfg.lastDoc === 'object' ? cfg.lastDoc : null;
          sync.lastRemote = cfg.lastRemote && typeof cfg.lastRemote === 'object' ? cfg.lastRemote : null;
        }
      }
    } catch (e) { /* ignora */ }
  }

  function saveSyncConfig() {
    const cfg = { code: sync.code, lastSyncAt: sync.lastSyncAt || 0, lastDoc: sync.lastDoc || null, lastRemote: sync.lastRemote || null };
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(cfg)); } catch (e) { /* ignora */ }
    idbSet('sync', cfg).catch(() => {});
  }

  function setSyncStatus(status) {
    sync.status = status;
    const btn = $('#btn-sync');
    const label = $('#sync-label');
    if (btn) {
      btn.classList.toggle('is-on', status === 'synced' || status === 'syncing');
      btn.classList.toggle('is-syncing', status === 'syncing');
      btn.classList.toggle('is-error', status === 'offline' || status === 'error');
    }
    if (label) {
      if (status === 'off') label.textContent = 'Sincronizar';
      else if (status === 'syncing') label.textContent = 'Sincronizando...';
      else if (status === 'synced') label.textContent = 'Sincronizado';
      else if (status === 'offline') label.textContent = 'Sem conexão';
      else label.textContent = 'Sincronizar';
    }
    updateSyncMsg();
  }

  function updateSyncMsg() {
    const el = $('#sync-msg');
    if (!el) return;
    el.className = 'sync-msg';
    if (!sync.code) { el.textContent = ''; return; }
    if (sync.status === 'synced') {
      el.textContent = '✓ Sincronizado' + (sync.lastSyncAt ? ' às ' + fmtClock(sync.lastSyncAt) : '');
      el.classList.add('ok');
    } else if (sync.status === 'syncing') {
      el.textContent = '☁️ Sincronizando...';
    } else if (sync.status === 'offline') {
      el.textContent = 'Sem internet. Vai sincronizar quando a conexão voltar.';
      el.classList.add('err');
    } else if (sync.status === 'error') {
      el.textContent = 'Não conseguiu sincronizar agora. Vou tentar de novo em instantes.';
      el.classList.add('err');
    }
  }

  async function syncPull() {
    const res = await fetch(API_BASE + '/doc/' + encodeURIComponent(sync.code), {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store'
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('http ' + res.status);
    return res.json();
  }

  async function syncPushRaw(payload, savedAt) {
    const res = await fetch(API_BASE + '/doc/' + encodeURIComponent(sync.code), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ payload: payload, savedAt: savedAt })
    });
    if (res.status === 409) {
      let remote = null;
      try { remote = await res.json(); } catch (e) { remote = null; }
      return { conflict: true, remote: remote };
    }
    if (!res.ok) throw new Error('http ' + res.status);
    return { ok: true };
  }

  function contentOf(payload) {
    return {
      trips: payload && Array.isArray(payload.trips) ? payload.trips : [],
      done: payload && payload.done && typeof payload.done === 'object' ? payload.done : {},
      skipped: payload && payload.skipped && typeof payload.skipped === 'object' ? payload.skipped : {}
    };
  }

  // Resumo curto do que mudou entre duas versões, para mostrar no aviso e no diálogo de sincronização.
  function summarizeChanges(before, after) {
    const indexStops = (c) => {
      const map = {};
      (c.trips || []).forEach((t) => (t.days || []).forEach((d) => (d.stops || []).forEach((s) => { map[s.id] = s; })));
      return map;
    };
    const b = indexStops(before);
    const a = indexStops(after);
    let added = 0, removed = 0, edited = 0;
    Object.keys(a).forEach((id) => {
      if (!b[id]) added++;
      else if (RoteiroMerge.canon(b[id]) !== RoteiroMerge.canon(a[id])) edited++;
    });
    Object.keys(b).forEach((id) => { if (!a[id]) removed++; });
    let doneOn = 0, doneOff = 0, skipOn = 0;
    const bd = before.done || {}, ad = after.done || {}, bs = before.skipped || {}, as = after.skipped || {};
    Object.keys(ad).forEach((id) => { if (ad[id] && !bd[id]) doneOn++; });
    Object.keys(bd).forEach((id) => { if (bd[id] && !ad[id]) doneOff++; });
    Object.keys(as).forEach((id) => { if (as[id] && !bs[id]) skipOn++; });
    const tripsAdded = Math.max(0, (after.trips || []).length - (before.trips || []).length);
    const parts = [];
    if (tripsAdded) parts.push(tripsAdded + (tripsAdded === 1 ? ' viagem nova' : ' viagens novas'));
    if (added) parts.push(added + (added === 1 ? ' parada adicionada' : ' paradas adicionadas'));
    if (removed) parts.push(removed + (removed === 1 ? ' parada removida' : ' paradas removidas'));
    if (edited) parts.push(edited + (edited === 1 ? ' parada editada' : ' paradas editadas'));
    if (doneOn) parts.push(doneOn + (doneOn === 1 ? ' concluída' : ' concluídas'));
    if (doneOff) parts.push(doneOff + (doneOff === 1 ? ' desmarcada' : ' desmarcadas'));
    if (skipOn) parts.push(skipOn + (skipOn === 1 ? ' pulada' : ' puladas'));
    if (parts.length) return parts.join(' · ');
    return '';
  }

  function sameContent(a, b) {
    return RoteiroMerge.sameContent(contentOf(a), contentOf(b));
  }

  function payloadWithStamp(payload, stamp) {
    const out = {
      trips: payload.trips,
      done: payload.done || {},
      skipped: payload.skipped || {},
      activeTripId: payload.activeTripId || '',
      savedAt: stamp
    };
    if (device) out.lastBy = { name: device.name, at: stamp };
    return out;
  }

  function pickActiveTrip(trips, a, b) {
    if (trips.some((t) => t.id === a)) return a;
    if (trips.some((t) => t.id === b)) return b;
    return trips[0] ? trips[0].id : '';
  }

  function loadSyncBase() {
    try {
      const raw = localStorage.getItem(SYNC_BASE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && saved.code && saved.payload && Array.isArray(saved.payload.trips)) return saved;
      }
    } catch (e) { /* ignora */ }
    return null;
  }

  function setSyncBase(payload, savedAt) {
    if (!sync.code || !payload) return;
    sync.base = {
      code: sync.code,
      savedAt: Number(savedAt) || 0,
      payload: {
        trips: clone(payload.trips),
        done: clone(payload.done || {}),
        skipped: clone(payload.skipped || {}),
        activeTripId: payload.activeTripId || ''
      }
    };
    if (payload.lastBy && payload.lastBy.name) {
      sync.lastDoc = { name: String(payload.lastBy.name), at: Number(payload.lastBy.at) || Number(savedAt) || 0 };
    } else if (Number(savedAt)) {
      sync.lastDoc = sync.lastDoc || null;
    }
    try { localStorage.setItem(SYNC_BASE_KEY, JSON.stringify(sync.base)); } catch (e) { /* ignora */ }
    idbSet('syncBase', sync.base).catch(() => {});
  }

  function clearSyncBase() {
    sync.base = null;
    try { localStorage.removeItem(SYNC_BASE_KEY); } catch (e) { /* ignora */ }
    idbSet('syncBase', null).catch(() => {});
  }

  function adoptContent(payload, savedAt) {
    const norm = normalizeSaved(payload);
    if (!norm) return false;
    state.trips = norm.trips;
    state.done = norm.done;
    state.skipped = norm.skipped;
    if (!state.trips.some((t) => t.id === state.activeTripId)) {
      state.activeTripId = state.trips.some((t) => t.id === norm.activeTripId) ? norm.activeTripId : state.trips[0].id;
    }
    state.query = '';
    state.savedAt = Math.max(Number(savedAt) || 0, norm.savedAt || 0);
    persistState();
    render();
    updateSaveStatus(true);
    return true;
  }

  function noteRemoteChange(remotePayload, savedAt, before, after, silent) {
    const by = remotePayload && remotePayload.lastBy && remotePayload.lastBy.name ? String(remotePayload.lastBy.name) : '';
    const summary = summarizeChanges(before, after);
    const at = Number(remotePayload && remotePayload.lastBy && remotePayload.lastBy.at) || Number(savedAt) || 0;
    sync.lastRemote = { name: by, at: at, summary: summary, seenAt: Date.now() };
    saveSyncConfig();
    if (!silent) {
      const from = by ? 'Do ' + by : 'Dos outros aparelhos';
      toast('☁️ ' + from + (summary ? ': ' + summary : ' · roteiro atualizado'));
    }
  }

  function applyRemote(payload, savedAt, silent) {
    const before = contentOf(state);
    const adopted = adoptContent(payload, savedAt);
    if (!adopted) throw new Error('payload inválido');
    setSyncBase(payload, savedAt);
    if (!sameContent(before, payload)) {
      clearHistory();
      noteRemoteChange(payload, savedAt, before, contentOf(state), silent);
    }
  }

  // Aplica o resultado da junção no aparelho e devolve o documento a enviar.
  function applyMerged(merged, stamp, localActive, remoteActive) {
    const payload = payloadWithStamp({
      trips: merged.trips,
      done: merged.done,
      skipped: merged.skipped || {},
      activeTripId: pickActiveTrip(merged.trips, localActive, remoteActive)
    }, stamp);
    if (!sameContent(payload, state)) {
      adoptContent(payload, stamp);
      clearHistory();
    } else {
      state.savedAt = stamp;
      persistState();
    }
    return payload;
  }

  function hasLegacyEmergency(payload) {
    return !!(payload && typeof payload === 'object' && Object.prototype.hasOwnProperty.call(payload, 'emergency'));
  }

  // Documentos antigos podiam guardar um bloco de emergência. Reescreve o documento na nuvem sem esse campo.
  async function cleanLegacyRemote(remotePayload, remoteAt) {
    if (!hasLegacyEmergency(remotePayload)) return true;
    const stamp = Math.max(nextStamp(), (Number(remoteAt) || 0) + 1);
    const payload = payloadWithStamp(statePayload(), stamp);
    const res = await syncPushRaw(payload, stamp);
    if (res.conflict) return false;
    state.savedAt = stamp;
    persistState();
    setSyncBase(payload, stamp);
    return true;
  }

  async function syncRound(opts) {
    const silent = !!(opts && opts.silent);
    for (let attempt = 0; attempt < 4; attempt++) {
      const remote = await syncPull();
      const local = statePayload();
      const localContent = contentOf(local);

      if (!remote || !remote.payload || !Array.isArray(remote.payload.trips)) {
        // A nuvem ainda não tem este roteiro: envia o que está aqui.
        const stamp = nextStamp();
        const payload = payloadWithStamp(local, stamp);
        const res = await syncPushRaw(payload, stamp);
        if (res.conflict) continue;
        state.savedAt = stamp;
        persistState();
        setSyncBase(payload, stamp);
        return true;
      }

      const remotePayload = remote.payload;
      const remoteAt = Number(remote.savedAt) || 0;
      const remoteContent = contentOf(remotePayload);
      const base = (sync.base && sync.base.code === sync.code && sync.base.payload) ? sync.base : null;

      if (base) {
        const baseContent = contentOf(base.payload);
        const localChanged = !sameContent(localContent, baseContent);
        const remoteChanged = !sameContent(remoteContent, baseContent);

        if (!localChanged && !remoteChanged) {
          if (!(await cleanLegacyRemote(remotePayload, remoteAt))) continue;
          return true;
        }

        if (!localChanged && remoteChanged) {
          applyRemote(remotePayload, remoteAt, silent);
          if (!(await cleanLegacyRemote(remotePayload, remoteAt))) continue;
          return true;
        }

        if (localChanged && !remoteChanged) {
          const stamp = Math.max(nextStamp(), remoteAt + 1);
          const payload = payloadWithStamp(local, stamp);
          const res = await syncPushRaw(payload, stamp);
          if (res.conflict) continue;
          state.savedAt = stamp;
          persistState();
          setSyncBase(payload, stamp);
          return true;
        }

        // Os dois lados mudaram: junta as alterações por viagem, dia e parada.
        const merged = RoteiroMerge.mergeState(baseContent, localContent, remoteContent, { tieBreak: 'local' });
        if (sameContent(merged, remoteContent)) {
          applyRemote(remotePayload, remoteAt, silent);
          if (!(await cleanLegacyRemote(remotePayload, remoteAt))) continue;
          return true;
        }
        const stamp = Math.max(nextStamp(), remoteAt + 1);
        const changedLocal = !sameContent(merged, localContent);
        const payload = applyMerged(merged, stamp, local.activeTripId, remotePayload.activeTripId);
        if (changedLocal) noteRemoteChange(remotePayload, remoteAt, localContent, merged, silent);
        const res = await syncPushRaw(payload, stamp);
        if (res.conflict) continue;
        setSyncBase(payload, stamp);
        return true;
      }

      // Primeira sincronização deste aparelho com este código (sem versão base guardada).
      if (sameContent(localContent, remoteContent)) {
        setSyncBase(remotePayload, remoteAt);
        if (!(await cleanLegacyRemote(remotePayload, remoteAt))) continue;
        return true;
      }
      if (!state.savedAt) {
        applyRemote(remotePayload, remoteAt, silent);
        if (!(await cleanLegacyRemote(remotePayload, remoteAt))) continue;
        return true;
      }
      const merged = RoteiroMerge.mergeState(null, localContent, remoteContent, { tieBreak: 'local' });
      if (sameContent(merged, remoteContent)) {
        applyRemote(remotePayload, remoteAt, silent);
        if (!(await cleanLegacyRemote(remotePayload, remoteAt))) continue;
        return true;
      }
      const stamp = Math.max(nextStamp(), remoteAt + 1);
      const changedLocal = !sameContent(merged, localContent);
      const payload = applyMerged(merged, stamp, local.activeTripId, remotePayload.activeTripId);
      if (changedLocal) noteRemoteChange(remotePayload, remoteAt, localContent, merged, silent);
      const res = await syncPushRaw(payload, stamp);
      if (res.conflict) continue;
      setSyncBase(payload, stamp);
      return true;
    }
    throw new Error('sync: tentativas esgotadas');
  }

  async function syncNow(opts) {
    if (!sync.code || syncBusy) return;
    if (navigator.onLine === false) { setSyncStatus('offline'); return; }
    if (!window.RoteiroMerge) { setSyncStatus('error'); return; }
    syncBusy = true;
    setSyncStatus('syncing');
    try {
      await syncRound(opts);
      sync.lastSyncAt = Date.now();
      saveSyncConfig();
      setSyncStatus('synced');
      syncPhotos();
    } catch (err) {
      setSyncStatus(navigator.onLine === false ? 'offline' : 'error');
    } finally {
      syncBusy = false;
    }
  }

  function scheduleSyncPush() {
    if (!sync.code) return;
    if (syncPushTimer) clearTimeout(syncPushTimer);
    syncPushTimer = setTimeout(() => { syncPushTimer = null; syncNow({ silent: true }); }, 700);
  }

  async function startSync() {
    if (!sync.code) {
      sync.code = generateSyncCode();
      clearSyncBase();
      if (!state.savedAt) saveState();
      saveSyncConfig();
    }
    renderSyncDialog();
    await syncNow({ silent: true });
    renderSyncDialog();
    if (sync.status === 'synced') toast('☁️ Sincronização ativada. Escaneie o QR Code no celular');
  }

  async function joinSync(raw) {
    const code = parseCodeInput(raw);
    if (code.length < 16) {
      setSyncMsgText('Código inválido. Confira o código e tente de novo.', 'err');
      return;
    }
    if (sync.code !== code) {
      // Confere se o código existe antes de trocar, para não criar um roteiro novo por engano.
      const prevCode = sync.code;
      sync.code = code;
      try {
        const probe = await syncPull();
        if (!probe || !probe.payload || !Array.isArray(probe.payload.trips)) {
          sync.code = prevCode || '';
          saveSyncConfig();
          renderSyncDialog();
          setSyncMsgText('Código não encontrado. Confira o código e tente de novo.', 'err');
          return;
        }
      } catch (e) {
        sync.code = prevCode || '';
        saveSyncConfig();
        renderSyncDialog();
        setSyncMsgText('Não consegui conectar agora. Verifique a internet e tente de novo.', 'err');
        return;
      }
      clearSyncBase();
    }
    sync.code = code;
    saveSyncConfig();
    renderSyncDialog();
    setSyncStatus('syncing');
    await syncNow({ silent: false });
    renderSyncDialog();
    if (sync.status === 'synced') toast('☁️ Aparelho conectado à sincronização');
  }

  function disableSync() {
    sync.code = '';
    sync.lastSyncAt = 0;
    clearSyncBase();
    setSyncStatus('off');
    try { localStorage.removeItem(SYNC_KEY); } catch (e) { /* ignora */ }
    idbSet('sync', { code: '', lastSyncAt: 0 }).catch(() => {});
    renderSyncDialog();
    toast('Sincronização desativada neste aparelho');
  }

  function setSyncMsgText(text, cls) {
    const el = $('#sync-msg');
    if (!el) return;
    el.className = 'sync-msg' + (cls ? ' ' + cls : '');
    el.textContent = text;
  }

  function copyText(text) {
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e) { return false; }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallback());
    }
    return Promise.resolve(fallback());
  }

  function renderSyncQr(container) {
    if (!container) return;
    if (typeof window.qrcode !== 'function') { container.innerHTML = ''; return; }
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(syncLink());
      qr.make();
      container.innerHTML = qr.createSvgTag(4, 2);
    } catch (e) { container.innerHTML = ''; }
  }

  function renderSyncDialog() {
    const body = $('#sync-body');
    if (!body) return;
    if (!sync.code) {
      body.innerHTML =
        '<p class="sync-text">Ative a sincronização uma vez no computador e no celular. Depois, tudo o que você mudar em um aparelho aparece sozinho no outro, sem exportar nem importar.</p>' +
        '<div class="sync-actions"><button type="button" class="btn btn-primary" data-sync="create">✨ Criar código de sincronização</button></div>' +
        '<div class="sync-sep"><span>ou já tem um código?</span></div>' +
        '<div class="sync-row">' +
          '<input id="sync-code-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Cole o código aqui" maxlength="64" aria-label="Código de sincronização">' +
          '<button type="button" class="btn btn-primary" data-sync="join">Conectar</button>' +
        '</div>' +
        '<p class="sync-text sync-small">O código funciona como uma senha do seu roteiro. Não compartilhe com outras pessoas.</p>';
    } else {
      const docInfo = sync.lastDoc && sync.lastDoc.name
        ? esc(sync.lastDoc.name) + (sync.lastDoc.at ? ' · ' + esc(fmtWhen(sync.lastDoc.at)) : '')
        : 'Ainda sem envio';
      const remoteInfo = sync.lastRemote
        ? (sync.lastRemote.name ? 'Do ' + esc(sync.lastRemote.name) : 'Da nuvem') + (sync.lastRemote.at ? ' · ' + esc(fmtWhen(sync.lastRemote.at)) : '') +
          (sync.lastRemote.summary ? '<br><span class="sync-info-detail">' + esc(sync.lastRemote.summary) + '</span>' : '')
        : 'Nenhuma novidade ainda';
      body.innerHTML =
        '<p class="sync-text">No celular, aponte a câmera para o QR Code (ou abra o link). O roteiro será sincronizado automaticamente.</p>' +
        '<div class="sync-code-box">' +
          '<div id="sync-qr" class="sync-qr" aria-label="QR Code do roteiro"></div>' +
          '<span class="sync-code" id="sync-code-text">' + esc(formatCode(sync.code)) + '</span>' +
        '</div>' +
        '<p class="sync-text sync-small">No outro aparelho, toque em “☁️ Sincronizar”, cole o código e toque em “Conectar”. Guarde o código: ele é a única forma de reconectar.</p>' +
        '<div class="sync-info">' +
          '<div class="sync-info-row"><span>Último envio à nuvem</span><strong>' + docInfo + '</strong></div>' +
          '<div class="sync-info-row"><span>Última novidade recebida</span><strong>' + remoteInfo + '</strong></div>' +
          '<div class="sync-info-row"><span>Fotos</span><strong id="photo-sync-info">' + esc(photoSyncText()) + '</strong></div>' +
        '</div>' +
        '<label class="sync-device">Nome deste aparelho' +
          '<input id="sync-device-name" type="text" maxlength="40" autocomplete="off" value="' + esc(device ? device.name : '') + '" placeholder="Ex.: Celular">' +
        '</label>' +
        '<p class="sync-text sync-small">O nome ajuda a ver qual aparelho alterou por último. Ele não aparece no roteiro.</p>' +
        '<div class="sync-actions">' +
          '<button type="button" class="btn" data-sync="copy">Copiar código</button>' +
          '<button type="button" class="btn" data-sync="copylink">Copiar link</button>' +
          '<button type="button" class="btn" data-sync="now">🔄 Puxar e enviar agora</button>' +
        '</div>' +
        '<div class="sync-actions">' +
          '<button type="button" class="btn btn-ghost btn-small" data-sync="off">Desativar neste aparelho</button>' +
        '</div>';
      renderSyncQr($('#sync-qr'));
    }
    updateSyncMsg();
    updatePhotoSyncUi();
  }

  function initSyncUi() {
    const btn = $('#btn-sync');
    if (btn) {
      btn.addEventListener('click', () => {
        renderSyncDialog();
        $('#sync-dialog').showModal();
      });
    }
    const dlg = $('#sync-dialog');
    if (!dlg) return;
    dlg.addEventListener('click', async (e) => {
      const actionBtn = e.target.closest('[data-sync]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.sync;
      if (action === 'create') {
        await startSync();
      } else if (action === 'join') {
        const input = $('#sync-code-input');
        await joinSync(input ? input.value : '');
      } else if (action === 'copy') {
        const ok = await copyText(formatCode(sync.code));
        toast(ok ? 'Código copiado 📋' : 'Selecione o código e copie manualmente');
      } else if (action === 'copylink') {
        const ok = await copyText(syncLink());
        toast(ok ? 'Link copiado 📋' : 'Selecione o link e copie manualmente');
      } else if (action === 'now') {
        await syncNow({ silent: false });
        renderSyncDialog();
        syncPhotos();
        toast(sync.status === 'synced' ? 'Sincronizado ✓' : 'Vou tentar de novo em instantes');
      } else if (action === 'off') {
        if (window.confirm('Desativar a sincronização neste aparelho? O roteiro continua salvo aqui.')) disableSync();
      }
    });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target && e.target.id === 'sync-code-input') {
        e.preventDefault();
        joinSync(e.target.value);
      }
    });
    dlg.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'sync-device-name') {
        saveDeviceName(e.target.value);
        renderSyncDialog();
        toast('Nome do aparelho salvo');
      }
    });
  }

  async function initSync() {
    loadDevice();
    initSyncUi();
    loadSyncConfig();
    sync.base = loadSyncBase();
    if (!sync.code) {
      try {
        const cfg = await idbGet('sync');
        if (cfg && typeof cfg.code === 'string' && cfg.code) {
          sync.code = cfg.code;
          sync.lastSyncAt = Number(cfg.lastSyncAt) || 0;
          try { localStorage.setItem(SYNC_KEY, JSON.stringify({ code: sync.code, lastSyncAt: sync.lastSyncAt })); } catch (e) { /* ignora */ }
        }
      } catch (e) { /* sem backup de config */ }
    }
    if (sync.code && (!sync.base || sync.base.code !== sync.code)) {
      try {
        const savedBase = await idbGet('syncBase');
        if (savedBase && savedBase.code === sync.code && savedBase.payload && Array.isArray(savedBase.payload.trips)) {
          sync.base = savedBase;
          try { localStorage.setItem(SYNC_BASE_KEY, JSON.stringify(savedBase)); } catch (e) { /* ignora */ }
        } else {
          sync.base = null;
        }
      } catch (e) { sync.base = null; }
    }

    let fromUrl = '';
    try {
      const sp = new URLSearchParams(location.search);
      if (sp.get('sync')) fromUrl = sp.get('sync');
      else if (location.hash.indexOf('#sync=') === 0) fromUrl = decodeURIComponent(location.hash.slice(6));
    } catch (e) { /* ignora */ }

    if (fromUrl) {
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignora */ }
      await joinSync(fromUrl);
    } else if (sync.code) {
      setSyncStatus('syncing');
      await syncNow({ silent: true });
    } else {
      setSyncStatus('off');
    }

    window.addEventListener('online', () => { if (sync.code) syncNow({ silent: true }); });
    window.addEventListener('offline', () => { if (sync.code) setSyncStatus('offline'); });
    window.addEventListener('focus', () => { if (sync.code) syncNow({ silent: true }); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && sync.code) syncNow({ silent: true });
    });
    setInterval(() => {
      if (sync.code && document.visibilityState === 'visible') syncNow({ silent: true });
    }, 20000);
  }

  /* ---------- Instalação (PWA) ---------- */
  let deferredPrompt = null;

  function isStandalone() {
    if (window.navigator.standalone === true) return true;
    if (!window.matchMedia) return false;
    return window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches;
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function updateInstallBtn() {
    const btn = $('#btn-install');
    if (btn) btn.hidden = isStandalone();
  }

  function showInstallHelp() {
    const steps = $('#install-steps');
    const sub = $('#install-sub');
    if (!steps) return;
    if (isIOS()) {
      sub.textContent = 'No iPhone ou iPad, use o Safari para ter o app na tela inicial.';
      steps.innerHTML = '<li>Abra este site no <strong>Safari</strong>.</li>' +
        '<li>Toque no botão <strong>Compartilhar</strong> (o quadrado com uma seta para cima).</li>' +
        '<li>Toque em <strong>“Adicionar à Tela de Início”</strong>.</li>' +
        '<li>Toque em <strong>Adicionar</strong>. O app aparece na tela inicial.</li>';
    } else {
      sub.textContent = 'Use o menu do navegador para colocar o roteiro na tela inicial.';
      steps.innerHTML = '<li>Abra o <strong>menu do navegador</strong> (o botão ⋮ no canto).</li>' +
        '<li>Toque em <strong>“Instalar app”</strong> ou <strong>“Adicionar à tela inicial”</strong>.</li>' +
        '<li>Confirme em <strong>Instalar</strong>. O app aparece na tela inicial.</li>' +
        '<li>Dica: o roteiro abre rápido e funciona sem internet depois da primeira vez.</li>';
    }
    const dlg = $('#install-dialog');
    if (dlg) dlg.showModal();
  }

  function initInstall() {
    const btn = $('#btn-install');
    updateInstallBtn();

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      updateInstallBtn();
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      const b = $('#btn-install');
      if (b) b.hidden = true;
      toast('App instalado! 🎉');
    });

    if (window.matchMedia) {
      const mq = window.matchMedia('(display-mode: standalone)');
      const onChange = () => updateInstallBtn();
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }

    if (btn) {
      btn.addEventListener('click', async () => {
        if (deferredPrompt) {
          const promptEvent = deferredPrompt;
          deferredPrompt = null;
          try {
            promptEvent.prompt();
            const choice = await promptEvent.userChoice;
            if (choice && choice.outcome === 'accepted') {
              toast('Instalando o app... 📲');
            }
          } catch (err) { /* prompt não disponível */ }
          return;
        }
        showInstallHelp();
      });
    }
  }

  function initServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* sem suporte ou fora de HTTPS */ });
    });
  }

  /* ---------- Imprimir / salvar em PDF ---------- */
  function initPrint() {
    let closedBefore = [];
    window.addEventListener('beforeprint', () => {
      closedBefore = Array.from(document.querySelectorAll('details.day-legs:not([open]), details.trip-list-card:not([open])'));
      closedBefore.forEach((d) => { d.open = true; });
    });
    window.addEventListener('afterprint', () => {
      closedBefore.forEach((d) => { d.open = false; });
      closedBefore = [];
    });
    const btn = $('#btn-print');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const isIos = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (isIos || typeof window.print !== 'function') {
        toast('Para imprimir ou salvar em PDF, toque em Compartilhar → Imprimir.');
        return;
      }
      window.print();
    });
  }

  /* ---------- Adiar parada ---------- */
  function openPostpone(stopId) {
    const found = findStop(stopId);
    if (!found) return;
    const trip = found.trip;
    const later = trip.days.filter((d) => d.date > found.day.date);
    const sub = document.getElementById('postpone-sub');
    const list = document.getElementById('postpone-days');
    if (sub) sub.textContent = found.stop.title + ' · ' + fmtLong(found.day.date);
    if (list) {
      if (!later.length) {
        list.innerHTML = '<p class="attach-empty">Não há dia depois deste na viagem. Você pode pular a parada ou remover o dia/estender a viagem.</p>';
      } else {
        list.innerHTML = later.map((d) =>
          '<button type="button" class="btn postpone-day" data-postpone-to="' + esc(d.id) + '" data-stop="' + esc(stopId) + '">Dia ' + (trip.days.indexOf(d) + 1) + ' · ' + esc(fmtLong(d.date)) + '</button>'
        ).join('');
      }
    }
    const dlg = document.getElementById('postpone-dialog');
    if (dlg && !dlg.open) dlg.showModal();
  }

  function moveStopToDay(stopId, targetDayId) {
    const found = findStop(stopId);
    if (!found) return;
    const target = findDay(targetDayId);
    if (!target || target.day.id === found.day.id) return;
    pushUndo('Adiar ' + found.stop.title);
    found.day.stops.splice(found.index, 1);
    target.day.stops.push(found.stop);
    saveState();
    const dlg = document.getElementById('postpone-dialog');
    if (dlg && dlg.open) dlg.close();
    render();
    const sec = document.getElementById('day-' + target.day.id);
    if (sec) sec.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    toast('⏭ ' + found.stop.title + ' foi para o Dia ' + (target.dayIndex + 1) + ' · ' + fmtShort(target.day.date));
  }

  function initPostponeUi() {
    const dlg = document.getElementById('postpone-dialog');
    if (!dlg) return;
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-postpone-to]');
      if (b) moveStopToDay(b.dataset.stop, b.dataset.postponeTo);
    });
  }

  /* ---------- Anexos: ligação dos controles ---------- */
  function bindFileInput(btnId, inputId, getOwner, after) {
    const btn = document.getElementById(btnId);
    const input = document.getElementById(inputId);
    if (!btn || !input) return;
    btn.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const owner = getOwner();
      if (!owner) { input.value = ''; return; }
      const added = await addFiles(owner, input.files);
      input.value = '';
      if (added) {
        renderStopFiles();
        renderDays();
      }
      if (typeof after === 'function') after();
    });
  }

  function bindPhotoInput(btnId, inputId) {
    const btn = document.getElementById(btnId);
    const input = document.getElementById(inputId);
    if (!btn || !input) return;
    btn.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const owner = stopFilesOwner;
      const files = Array.from(input.files || []);
      input.value = '';
      if (!owner || !files.length) return;
      const added = await addPhotos(owner, files);
      if (added) {
        renderStopPhotos();
        renderDays();
        if (isTimelineOpen()) refreshTimeline();
      }
    });
  }

  function initFilesUi() {
    bindFileInput('btn-attach', 'stop-file-input', () => stopFilesOwner);
    bindFileInput('btn-diary-photo', 'diary-file-input', () => diaryOwner, () => renderDiaryFiles());
    bindPhotoInput('btn-camera', 'stop-camera-input');
    bindPhotoInput('btn-gallery', 'stop-gallery-input');
    const tlBtn = document.getElementById('btn-timeline');
    if (tlBtn) tlBtn.addEventListener('click', openTimeline);
    const tlDlg = document.getElementById('timeline-dialog');
    if (tlDlg) tlDlg.addEventListener('close', () => revokePhotoUrls('timeline'));
    const diaryForm = document.getElementById('diary-form');
    if (diaryForm) {
      diaryForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const dayId = String(diaryForm.elements.dayId.value || '');
        const info = findDay(dayId);
        const dlg = document.getElementById('diary-dialog');
        if (!info) { if (dlg) dlg.close(); return; }
        const text = String(diaryForm.elements.text.value || '').trim().slice(0, 2000);
        pushUndo('Diário do dia');
        if (text) info.day.diary = text; else delete info.day.diary;
        saveState();
        if (dlg) dlg.close();
        render();
        toast(text ? '📔 Diário salvo' : 'Diário apagado');
      });
    }
    document.addEventListener('click', (e) => {
      const open = e.target.closest('[data-open-file]');
      if (open) { e.preventDefault(); openFile(open.dataset.openFile); return; }
      const del = e.target.closest('[data-del-file]');
      if (del) { e.preventDefault(); removeFile(del.dataset.delFile); return; }
      const delPhoto = e.target.closest('[data-del-photo]');
      if (delPhoto) { e.preventDefault(); removePhoto(delPhoto.dataset.delPhoto); }
    });
    const dlg = document.getElementById('file-dialog');
    if (dlg) {
      dlg.addEventListener('close', () => {
        if (fileViewUrl) { try { URL.revokeObjectURL(fileViewUrl); } catch (e) { /* ignora */ } }
        fileViewUrl = '';
        const view = document.getElementById('file-view');
        if (view) view.innerHTML = '';
        const newTab = document.getElementById('file-newtab');
        if (newTab) newTab.href = '#';
      });
    }
  }

  /* ---------- Início ---------- */
  initTheme();
  const ongoingOnOpen = ongoingTrip();
  if (ongoingOnOpen && state.activeTripId !== ongoingOnOpen.id) {
    state.activeTripId = ongoingOnOpen.id;
    state.query = '';
  }
  render();
  initStorage();
  initInstall();
  initServiceWorker();
  initHistory();
  initFiles();
  initPrint();
  initPostponeUi();
  initFilesUi();
  initSync();
})();

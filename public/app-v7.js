(function () {
  'use strict';

  const STORAGE_KEY = 'roteiro-viagem-v1';
  const THEME_KEY = 'roteiro-tema';
  const SYNC_KEY = 'roteiro-sync-v1';
  const API_BASE = 'https://roteiro-sync-api-k52vcg.freebuff.site';
  const SYNC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const RING_C = 2 * Math.PI * 52;

  let sync = { code: '', status: 'off', lastSyncAt: 0 };
  let syncPushTimer = null;
  let syncBusy = false;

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

  function defaultState() {
    return {
      trips: clone(TRIPS_DATA),
      done: {},
      activeTripId: TRIPS_DATA[0] ? TRIPS_DATA[0].id : '',
      query: '',
      savedAt: 0
    };
  }

  function normalizeSaved(saved) {
    if (!saved || !Array.isArray(saved.trips) || !saved.trips.length) return null;
    return {
      trips: saved.trips,
      done: (saved.done && typeof saved.done === 'object') ? saved.done : {},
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
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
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

  function saveState(touch) {
    const isEdit = touch !== false;
    if (isEdit) state.savedAt = Date.now();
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
        state.activeTripId = backup.trips.some((t) => t.id === backup.activeTripId) ? backup.activeTripId : backup.trips[0].id;
        state.query = '';
        state.savedAt = backup.savedAt;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(statePayload())); } catch (e) { /* ignora */ }
        render();
        toast('Dados recuperados do backup do aparelho 💾');
      } else if (state.savedAt > 0) {
        idbSet('state', statePayload()).catch(() => {});
      }
    } catch (e) { /* sem backup: segue com os dados atuais */ }

    const st = $('#save-status');
    if (st && !st.textContent) {
      st.textContent = '✓ Salvamento automático ligado';
      st.classList.add('saved');
    }
  }

  // Mantém abas abertas do mesmo site em sincronia.
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const other = normalizeSaved(JSON.parse(e.newValue));
      if (!other) return;
      state.trips = other.trips;
      state.done = other.done;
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
        if (!state.done[stop.id]) return { day, dayIndex: di, stop };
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

  function renderTrip() {
    const app = $('#app');
    const trip = activeTrip();
    if (!trip) {
      app.innerHTML = '<p class="empty">Nenhuma viagem por aqui. Use “+ Nova viagem” para começar.</p>';
      return;
    }

    const st = tripStats(trip);
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    const offset = RING_C * (1 - pct / 100);

    const dayNav = trip.days.map((d, i) =>
      '<a class="day-pill" href="#day-' + esc(d.id) + '">Dia ' + (i + 1) + ' · ' + fmtShort(d.date) + '</a>'
    ).join('');

    app.innerHTML =
      '<section class="trip-hero' + (trip.cover ? '' : ' no-cover') + '">' +
        '<div class="hero-art" aria-hidden="true"' + (trip.cover ? ' style="--cover: url(&quot;' + esc(trip.cover) + '&quot;)"' : '') + '></div>' +
        '<div class="hero-inner">' +
          '<div class="hero-text">' +
            '<p class="hero-kicker">' + emojiFor(trip.title) + ' ' + esc(fmtRange(trip.startDate, trip.endDate)) + '</p>' +
            '<h2>' + esc(trip.title) + '</h2>' +
            '<p class="hero-meta"><span>' + st.days + (st.days === 1 ? ' dia' : ' dias') + '</span><span class="dot">•</span><span>' + st.total + (st.total === 1 ? ' parada' : ' paradas') + '</span></p>' +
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
        '<div class="search"><input id="search-input" type="search" placeholder="Buscar parada..." aria-label="Buscar parada" value="' + esc(state.query) + '"></div>' +
      '</div>' +
      '<div id="days"></div>';

    renderNext();
    renderDays();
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
        activeMaps.push(map);
      } catch (e) { /* mapa indisponível: o restante do dia continua funcionando */ }
    });
  }

  function renderDays() {
    const wrap = $('#days');
    const trip = activeTrip();
    if (!wrap || !trip) return;

    destroyMaps();

    const q = state.query.trim();
    const nq = norm(q);
    let shown = 0;
    const mapSpecs = [];

    const html = trip.days.map((day, di) => {
      const stops = day.stops
        .map((s, idx) => ({ s, idx }))
        .filter(({ s }) => !nq || norm([s.title, s.address, s.note, catOf(s.category).label].join(' ')).includes(nq));
      shown += stops.length;
      if (nq && !stops.length) return '';

      const count = stops.length;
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
        '</div>';
      }
      return '<section class="day" id="day-' + esc(day.id) + '">' +
        '<header class="day-head">' +
          '<div class="day-title"><span class="day-num" aria-hidden="true">' + num + '</span><h3>' + esc(fmtLong(day.date)) + '</h3></div>' +
          '<div class="day-tools">' +
            '<span class="day-count">' + count + (count === 1 ? ' parada' : ' paradas') + '</span>' +
            '<button type="button" class="btn btn-small btn-primary" data-act="add-stop" data-day="' + esc(day.id) + '">+ Parada</button>' +
            (day.stops.length === 0 && !nq
              ? '<button type="button" class="btn btn-small btn-ghost" data-act="del-day" data-day="' + esc(day.id) + '" title="Remover dia vazio">Remover dia</button>'
              : '') +
          '</div>' +
        '</header>' +
        mapHtml +
        '<div class="stops' + (nq ? ' no-anim' : '') + '">' +
          (count
            ? stops.map(({ s, idx }) => stopCard(trip, day, s, idx, day.stops.length, nq ? 0 : idx)).join('')
            : '<p class="day-empty">Nenhuma parada neste dia. Use “+ Parada” para adicionar.</p>') +
        '</div>' +
      '</section>';
    }).join('');

    const info = nq ? '<p class="search-info">🔎 ' + shown + (shown === 1 ? ' parada encontrada' : ' paradas encontradas') + ' para “' + esc(q) + '”</p>' : '';
    wrap.innerHTML = info + (html || '<p class="empty">Nenhuma parada encontrada.</p>');
    updateScrollEffects();
    setTimeout(() => initMaps(mapSpecs), 0);
  }

  function stopCard(trip, day, stop, idx, total, animIndex) {
    const cat = catOf(stop.category);
    const done = !!state.done[stop.id];
    return '<article class="stop' + (done ? ' done' : '') + '" style="--cat:' + cat.color + ';--i:' + animIndex + '" data-stop="' + esc(stop.id) + '">' +
      '<label class="stop-check" title="Marcar como concluída">' +
        '<input type="checkbox" data-act="toggle-done" data-stop="' + esc(stop.id) + '"' + (done ? ' checked' : '') + ' aria-label="Concluir ' + esc(stop.title) + '">' +
      '</label>' +
      '<div class="stop-time">' + (stop.time ? esc(stop.time) : '<span class="no-time">—</span>') + '</div>' +
      '<div class="stop-main">' +
        '<span class="chip"><span aria-hidden="true">' + cat.icon + '</span>' + esc(cat.label) + '</span>' +
        '<h4>' + esc(stop.title) + '</h4>' +
        (stop.address ? '<p class="stop-address">📍 ' + esc(stop.address) + '</p>' : '') +
        (stop.note ? '<p class="stop-note">' + esc(stop.note) + '</p>' : '') +
      '</div>' +
      '<div class="stop-actions">' +
        '<a class="icon-btn icon-go" href="' + esc(directionsUrl(trip, stop)) + '" target="_blank" rel="noopener" title="Ir até aqui a partir de onde você está" aria-label="Ir até aqui">🧭</a>' +
        '<a class="icon-btn" href="' + esc(mapUrl(trip, stop)) + '" target="_blank" rel="noopener" title="Abrir no Google Maps" aria-label="Abrir no Google Maps">🗺️</a>' +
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

    if (stopId) {
      const found = findStop(stopId);
      if (found) {
        const s = found.stop;
        form.elements.title.value = s.title || '';
        form.elements.category.value = CATEGORIES[s.category] ? s.category : 'other';
        form.elements.time.value = s.time || '';
        form.elements.address.value = s.address || '';
        form.elements.note.value = s.note || '';
      }
    } else {
      form.elements.category.value = 'landmark';
    }

    $('#stop-dialog').showModal();
    form.elements.title.focus();
  }

  /* ---------- Eventos: paradas, dias, abas ---------- */
  const app = $('#app');

  app.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (btn) {
      const act = btn.dataset.act;

      if (act === 'toggle-done') {
        const id = btn.dataset.stop;
        const found = findStop(id);
        if (!found) return;
        const checked = btn.checked;
        if (checked) state.done[id] = true;
        else delete state.done[id];
        const card = btn.closest('.stop');
        if (card) card.classList.toggle('done', checked);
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
        found.day.stops.splice(found.index, 1);
        delete state.done[found.stop.id];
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
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  });

  app.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'search-input') {
      state.query = e.target.value;
      renderDays();
    }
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
      note: String(fd.get('note') || '').trim()
    };

    if (stopId) {
      const found = findStop(stopId);
      if (found) {
        const s = found.stop;
        if (s.address !== data.address) {
          s.lat = null;
          s.lng = null;
        }
        Object.assign(s, data);
      }
      toast('Parada atualizada ✏️');
    } else {
      info.day.stops.push(Object.assign({ id: uid(), lat: null, lng: null }, data));
      toast('Parada adicionada 📍');
    }

    saveState();
    $('#stop-dialog').close();
    render();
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
      version: 1,
      exportedAt: new Date().toISOString(),
      trips: state.trips,
      done: state.done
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
    const fresh = defaultState();
    state.trips = fresh.trips;
    state.done = fresh.done;
    state.activeTripId = fresh.activeTripId;
    state.query = '';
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

  function loadSyncConfig() {
    try {
      const raw = localStorage.getItem(SYNC_KEY);
      if (raw) {
        const cfg = JSON.parse(raw);
        if (cfg && typeof cfg.code === 'string' && /^[A-Z0-9_-]{16,64}$/.test(cfg.code)) {
          sync.code = cfg.code;
          sync.lastSyncAt = Number(cfg.lastSyncAt) || 0;
        }
      }
    } catch (e) { /* ignora */ }
  }

  function saveSyncConfig() {
    const cfg = { code: sync.code, lastSyncAt: sync.lastSyncAt || 0 };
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

  async function syncPush() {
    const res = await fetch(API_BASE + '/doc/' + encodeURIComponent(sync.code), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ payload: statePayload(), savedAt: state.savedAt })
    });
    if (res.status === 409) return { conflict: true, remote: await res.json() };
    if (!res.ok) throw new Error('http ' + res.status);
    return { ok: true };
  }

  function adoptRemote(remotePayload, remoteSavedAt) {
    const norm = normalizeSaved(remotePayload);
    if (!norm) return false;
    state.trips = norm.trips;
    state.done = norm.done;
    if (!state.trips.some((t) => t.id === state.activeTripId)) {
      state.activeTripId = state.trips.some((t) => t.id === norm.activeTripId) ? norm.activeTripId : state.trips[0].id;
    }
    state.query = '';
    state.savedAt = Math.max(Number(remoteSavedAt) || 0, norm.savedAt || 0);
    const payload = statePayload();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(payload)); } catch (e) { /* ignora */ }
    idbSet('state', payload).catch(() => {});
    render();
    updateSaveStatus(true);
    return true;
  }

  async function syncNow(opts) {
    if (!sync.code || syncBusy) return;
    if (navigator.onLine === false) { setSyncStatus('offline'); return; }
    syncBusy = true;
    setSyncStatus('syncing');
    try {
      const remote = await syncPull();
      if (!remote) {
        if (state.savedAt > 0) {
          const r = await syncPush();
          if (r && r.conflict && r.remote) {
            const rAt = Number(r.remote.savedAt) || 0;
            if (rAt > (state.savedAt || 0)) adoptRemote(r.remote.payload, rAt);
          }
        }
      } else {
        const remoteAt = Number(remote.savedAt) || 0;
        const localAt = state.savedAt || 0;
        if (remoteAt > localAt) {
          if (adoptRemote(remote.payload, remoteAt) && !(opts && opts.silent)) {
            toast('☁️ Roteiro atualizado pelos outros aparelhos');
          }
        } else if (localAt > remoteAt) {
          const r = await syncPush();
          if (r && r.conflict && r.remote) {
            const rAt = Number(r.remote.savedAt) || 0;
            if (rAt > localAt) {
              if (adoptRemote(r.remote.payload, rAt)) toast('☁️ Roteiro atualizado pelos outros aparelhos');
            }
          }
        }
      }
      sync.lastSyncAt = Date.now();
      saveSyncConfig();
      setSyncStatus('synced');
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
      body.innerHTML =
        '<p class="sync-text">No celular, aponte a câmera para o QR Code (ou abra o link). O roteiro será sincronizado automaticamente.</p>' +
        '<div class="sync-code-box">' +
          '<div id="sync-qr" class="sync-qr" aria-label="QR Code do roteiro"></div>' +
          '<span class="sync-code" id="sync-code-text">' + esc(formatCode(sync.code)) + '</span>' +
        '</div>' +
        '<p class="sync-text sync-small">No outro aparelho, toque em “☁️ Sincronizar”, cole o código e toque em “Conectar”. Guarde o código: ele é a única forma de reconectar.</p>' +
        '<div class="sync-actions">' +
          '<button type="button" class="btn" data-sync="copy">Copiar código</button>' +
          '<button type="button" class="btn" data-sync="copylink">Copiar link</button>' +
          '<button type="button" class="btn" data-sync="now">🔄 Sincronizar agora</button>' +
        '</div>' +
        '<div class="sync-actions">' +
          '<button type="button" class="btn btn-ghost btn-small" data-sync="off">Desativar neste aparelho</button>' +
        '</div>';
      renderSyncQr($('#sync-qr'));
    }
    updateSyncMsg();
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
  }

  async function initSync() {
    initSyncUi();
    loadSyncConfig();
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

  /* ---------- Início ---------- */
  initTheme();
  render();
  initStorage();
  initInstall();
  initServiceWorker();
  initSync();
})();

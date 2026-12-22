/* Junta duas versões do roteiro (local e nuvem) sem perder alterações.
   Usa a última versão sincronizada (base) para detectar adições, edições e remoções.
   Funciona no navegador (window.RoteiroMerge) e no Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RoteiroMerge = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Texto estável para comparar conteúdo. O carimbo updatedAt só serve para desempatar e não conta como mudança.
  function canon(value) {
    if (value === undefined || value === null) return 'null';
    if (typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canon).join(',') + ']';
    const keys = Object.keys(value).filter((k) => k !== 'updatedAt' && value[k] !== undefined).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canon(value[k])).join(',') + '}';
  }

  function eq(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return a == null && b == null;
    if (typeof a !== 'object' || typeof b !== 'object') return false;
    return canon(a) === canon(b);
  }

  function sameContent(a, b) {
    return canon(a) === canon(b);
  }

  function updatedAtOf(x) {
    return Number(x && x.updatedAt) || 0;
  }

  function pickSide(local, remote, tie) {
    const lu = updatedAtOf(local);
    const ru = updatedAtOf(remote);
    if (lu > ru) return 'local';
    if (ru > lu) return 'remote';
    return tie === 'remote' ? 'remote' : 'local';
  }

  function mergeFields(base, local, remote, tie, fields) {
    const out = {};
    fields.forEach((key) => {
      const lv = local ? local[key] : undefined;
      const rv = remote ? remote[key] : undefined;
      const bv = base ? base[key] : undefined;
      let value;
      if (eq(lv, rv)) value = lv;
      else if (base && eq(lv, bv)) value = rv;
      else if (base && eq(rv, bv)) value = lv;
      else value = pickSide(local, remote, tie) === 'local' ? lv : rv;
      if (value !== undefined) out[key] = value;
    });
    return out;
  }

  function mergeStop(base, local, remote, tie) {
    const b = base || null;
    const l = local || null;
    const r = remote || null;
    const out = { id: (l || r).id };
    Object.assign(out, mergeFields(b, l, r, tie, ['title', 'time', 'category', 'address', 'note', 'hours', 'price', 'duration', 'phone', 'booking']));

    // Localização (lat/lng) é tratada como um par: um lado não mistura o ponto do outro.
    const ll = { lat: l ? l.lat : undefined, lng: l ? l.lng : undefined };
    const rl = { lat: r ? r.lat : undefined, lng: r ? r.lng : undefined };
    const bl = { lat: b ? b.lat : undefined, lng: b ? b.lng : undefined };
    let point;
    if (eq(ll, rl)) point = ll;
    else if (b && eq(ll, bl)) point = rl;
    else if (b && eq(rl, bl)) point = ll;
    else point = pickSide(l, r, tie) === 'local' ? ll : rl;
    if (point.lat !== undefined) out.lat = point.lat;
    if (point.lng !== undefined) out.lng = point.lng;

    const stamp = Math.max(updatedAtOf(l), updatedAtOf(r));
    if (stamp > 0) out.updatedAt = stamp;
    return out;
  }

  function mergeDay(base, local, remote, tie) {
    const out = { id: (local || remote).id };
    Object.assign(out, mergeFields(base || null, local || null, remote || null, tie, ['date']));
    const baseStops = base && Array.isArray(base.stops) ? base.stops : null;
    out.stops = mergeList(baseStops, local && local.stops, remote && remote.stops, mergeStop, tie);
    return out;
  }

  function mergeTrip(base, local, remote, tie) {
    const out = { id: (local || remote).id };
    Object.assign(out, mergeFields(base || null, local || null, remote || null, tie, ['title', 'startDate', 'endDate', 'cover']));
    const baseDays = base && Array.isArray(base.days) ? base.days : null;
    out.days = mergeList(baseDays, local && local.days, remote && remote.days, mergeDay, tie);
    return out;
  }

  function mergeDone(baseDone, localDone, remoteDone, tie) {
    const hasBase = !!(baseDone && typeof baseDone === 'object');
    const b = hasBase ? baseDone : {};
    const l = localDone && typeof localDone === 'object' ? localDone : {};
    const r = remoteDone && typeof remoteDone === 'object' ? remoteDone : {};
    const out = {};
    const ids = {};
    [b, l, r].forEach((o) => Object.keys(o).forEach((id) => { ids[id] = true; }));
    Object.keys(ids).forEach((id) => {
      const lv = !!l[id];
      const rv = !!r[id];
      const bv = !!b[id];
      let v;
      if (lv === rv) v = lv;
      else if (hasBase && lv === bv) v = rv;
      else if (hasBase && rv === bv) v = lv;
      else v = tie === 'remote' ? rv : lv;
      if (v) out[id] = true;
    });
    return out;
  }

  function indexById(list) {
    const map = {};
    list.forEach((item) => { if (item && item.id) map[item.id] = item; });
    return map;
  }

  function pickIds(arr, kept) {
    return arr.map((x) => x.id).filter((id) => kept[id]);
  }

  // Um lado reordenou se os itens que existiam na base e continuam existindo mudaram de posição relativa.
  function reordered(baseIds, ids) {
    const inIds = {};
    ids.forEach((id) => { inIds[id] = true; });
    const inBase = {};
    baseIds.forEach((id) => { inBase[id] = true; });
    const baseSeq = baseIds.filter((id) => inIds[id]);
    const seq = ids.filter((id) => inBase[id]);
    if (baseSeq.length !== seq.length) return false;
    for (let i = 0; i < seq.length; i++) if (baseSeq[i] !== seq[i]) return true;
    return false;
  }

  // Insere itens que só existem no outro lado perto do vizinho mais próximo.
  function insertMissing(order, otherIds) {
    const present = {};
    order.forEach((id) => { present[id] = true; });
    otherIds.forEach((id, i) => {
      if (present[id]) return;
      let before = -1;
      let after = -1;
      for (let j = i - 1; j >= 0; j--) {
        if (present[otherIds[j]]) { before = j; break; }
      }
      for (let k = i + 1; k < otherIds.length; k++) {
        if (present[otherIds[k]]) { after = k; break; }
      }
      let at;
      if (after < 0 && before >= 0) at = order.length; // adicionado no fim da lista
      else if (before < 0 && after >= 0) at = order.indexOf(otherIds[after]); // adicionado no início
      else if (before >= 0) at = order.indexOf(otherIds[before]) + 1;
      else at = order.length;
      order.splice(at, 0, id);
      present[id] = true;
    });
  }

  function mergeList(baseArr, localArr, remoteArr, mergeItem, tie) {
    const hasBase = Array.isArray(baseArr);
    const b = hasBase ? baseArr : [];
    const l = Array.isArray(localArr) ? localArr : [];
    const r = Array.isArray(remoteArr) ? remoteArr : [];
    const bMap = indexById(b);
    const lMap = indexById(l);
    const rMap = indexById(r);

    const ids = {};
    l.forEach((x) => { if (x && x.id) ids[x.id] = true; });
    r.forEach((x) => { if (x && x.id) ids[x.id] = true; });

    const kept = {};
    Object.keys(ids).forEach((id) => {
      const bi = hasBase ? (bMap[id] || null) : null;
      const li = lMap[id] || null;
      const ri = rMap[id] || null;
      if (li && ri) {
        if (hasBase && bi) {
          if (eq(li, ri)) kept[id] = li;
          else if (eq(li, bi)) kept[id] = ri;
          else if (eq(ri, bi)) kept[id] = li;
          else kept[id] = mergeItem(bi, li, ri, tie);
        } else {
          kept[id] = mergeItem(null, li, ri, tie);
        }
      } else if (li) {
        if (hasBase && bi && eq(li, bi)) return; // removido no outro aparelho
        kept[id] = li; // adicionado aqui, ou editado aqui e removido no outro (edição vence)
      } else if (ri) {
        if (hasBase && bi && eq(ri, bi)) return; // removido neste aparelho
        kept[id] = ri;
      }
    });

    const bIds = pickIds(b, kept);
    const lIds = pickIds(l, kept);
    const rIds = pickIds(r, kept);

    let order;
    if (!hasBase) {
      order = rIds.slice();
      insertMissing(order, lIds);
    } else {
      const lMoved = reordered(bIds, lIds);
      const rMoved = reordered(bIds, rIds);
      let primary = rIds;
      let secondary = lIds;
      if (lMoved && !rMoved) { primary = lIds; secondary = rIds; }
      else if (lMoved && rMoved && tie !== 'remote') { primary = lIds; secondary = rIds; }
      order = primary.slice();
      insertMissing(order, secondary);
    }
    return order.map((id) => kept[id]);
  }

  // Bloco de emergência: o todo é comparado sem updatedAt; em conflito, vence o editado por último.
  function mergeEmergency(base, local, remote, tie) {
    const clean = (v) => (v && typeof v === 'object')
      ? { notes: String(v.notes || ''), items: Array.isArray(v.items) ? v.items : [] }
      : { notes: '', items: [] };
    const b = base ? clean(base) : null;
    const l = clean(local);
    const r = clean(remote);
    let chosen;
    if (eq(l, r)) chosen = l;
    else if (b && eq(l, b)) chosen = r;
    else if (b && eq(r, b)) chosen = l;
    else if (updatedAtOf(local) > updatedAtOf(remote)) chosen = l;
    else if (updatedAtOf(remote) > updatedAtOf(local)) chosen = r;
    else chosen = tie === 'remote' ? r : l;
    const out = { notes: chosen.notes, items: chosen.items };
    const stamp = Math.max(updatedAtOf(local), updatedAtOf(remote));
    if (stamp > 0) out.updatedAt = stamp;
    return out;
  }

  function mergeState(base, local, remote, opts) {
    const tie = opts && opts.tieBreak === 'remote' ? 'remote' : 'local';
    const b = base || null;
    const l = local || { trips: [], done: {} };
    const r = remote || { trips: [], done: {} };
    const baseTrips = b && Array.isArray(b.trips) ? b.trips : null;
    const trips = mergeList(baseTrips, l.trips, r.trips, mergeTrip, tie);
    const baseDone = b && b.done && typeof b.done === 'object' ? b.done : null;
    const done = mergeDone(baseDone, l.done, r.done, tie);
    const baseSkipped = b && b.skipped && typeof b.skipped === 'object' ? b.skipped : null;
    const skipped = mergeDone(baseSkipped, l.skipped, r.skipped, tie);
    const emergency = mergeEmergency(b && b.emergency, l.emergency, r.emergency, tie);

    const alive = {};
    trips.forEach((t) => (t.days || []).forEach((d) => (d.stops || []).forEach((s) => { alive[s.id] = true; })));
    Object.keys(done).forEach((id) => { if (!alive[id]) delete done[id]; });
    Object.keys(skipped).forEach((id) => { if (!alive[id]) delete skipped[id]; });

    return { trips: trips, done: done, skipped: skipped, emergency: emergency };
  }

  return { mergeState: mergeState, sameContent: sameContent, canon: canon };
});

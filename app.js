/* SOMA v2 – offline workout log. Pure JS; all data lives in localStorage on the device. */
(() => {
  'use strict';

  const BODY = window.SOMA_BODY;
  const MUSCLES = BODY.MUSCLES;
  const MUSCLE_KEYS = ['glutes', 'quads', 'hamstrings', 'inner', 'outer', 'calves', 'biceps', 'triceps', 'shoulders', 'chest', 'upperback', 'lowerback', 'abs'];
  const EQUIP = ['Cable', 'Dumbbell', 'Machine', 'Free Weight', 'Bodyweight'];
  const TITLES = { exercises: 'Exercises', calendar: 'Calendar', analytics: 'Analytics' };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const svg = (d, extra) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${extra || ''}>${d}</svg>`;
  const ICON = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    minus: svg('<path d="M5 12h14"/>'),
    left: svg('<path d="M15 6l-6 6 6 6"/>'),
    right: svg('<path d="M9 6l6 6-6 6"/>'),
    cal: svg('<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>'),
    edit: svg('<path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>')
  };

  /* ---------- storage ---------- */
  const K = { ex: 'soma.v2.exercises', en: 'soma.v2.entries', ui: 'soma.v2.ui' };
  const mem = {};
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return k in mem ? mem[k] : d; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (e) {} }

  let exercises = store.get(K.ex, []);
  if (!Array.isArray(exercises)) exercises = [];
  let entries = store.get(K.en, []);
  if (!Array.isArray(entries)) entries = [];
  const UI_VER = 3;
  const ui = Object.assign({ tab: 'log', draft: null, anRange: 'month', anOff: 0, anFrom: null, anTo: null, anCMode: 'day', anEx: null }, store.get(K.ui, {}));
  if (!['week', 'month', 'all', 'custom'].includes(ui.anRange)) ui.anRange = 'month';
  if (ui.anCMode !== 'range') ui.anCMode = 'day';
  ui.anOff = 0; // every launch starts on the current week / month
  if (ui.ver !== UI_VER) { ui.draft = null; ui.ver = UI_VER; } // v2 drafts held pre-filled real numbers; start clean
  let draft = ui.draft && Array.isArray(ui.draft.rows) && ui.draft.rows.length ? ui.draft : null;
  let logDate = null; // null = today
  let form = { id: null, name: '', equipment: '', muscles: [] };
  let cal = null;
  let chartPts = [];

  const saveEx = () => store.set(K.ex, exercises);
  const saveEn = () => store.set(K.en, entries);
  const saveUi = () => { ui.draft = draft; store.set(K.ui, ui); };

  /* ---------- helpers ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = (n) => String(n).padStart(2, '0');
  const dstr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => dstr(new Date());
  const parseD = (s) => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const shift = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return dstr(d); };
  const curDate = () => logDate || today();
  const shortDate = (s) => { const d = parseD(s); return MON[d.getMonth()] + ' ' + d.getDate(); };
  const dayLabel = (s) => {
    if (s === today()) return 'Today, ' + shortDate(s);
    if (s === shift(today(), -1)) return 'Yesterday, ' + shortDate(s);
    const d = parseD(s);
    return DOW[d.getDay()] + ', ' + shortDate(s) + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
  };
  const longDay = (s) => parseD(s).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const fmtNum = (v) => String(Math.round(v * 100) / 100);
  const fmtVol = (v) => (Math.round(v * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 });
  const parseNum = (s) => parseFloat(String(s).replace(',', '.'));
  const setsVol = (sets) => sets.reduce((s, t) => s + t.reps * t.weight, 0);
  const cmp = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });

  const sortedEx = () => exercises.slice().sort((a, b) => cmp(a.name, b.name) || cmp(a.equipment, b.equipment));
  const exById = (id) => exercises.find((e) => e.id === id);
  // An exercise targets one or more muscles. Older data stored a single `muscle` string; musOf reads either shape.
  const musOf = (x) => {
    const raw = x && Array.isArray(x.muscles) ? x.muscles : x && x.muscle ? [x.muscle] : [];
    return MUSCLE_KEYS.filter((k) => raw.includes(k)); // canonical body order, no duplicates, no unknown keys
  };
  const musText = (x) => musOf(x).map((k) => MUSCLES[k]).join(' / ');
  const info = (e) => exById(e.exId) || e.snap || { name: 'Deleted exercise', equipment: '', muscles: [] };
  const metaLine = (x) => [x.equipment, musText(x)].filter(Boolean).join(' · ');
  const exLabel = (x) => (exercises.filter((e) => e.name.toLowerCase() === x.name.toLowerCase()).length > 1 ? `${x.name} (${x.equipment})` : x.name);
  const snapOf = (x) => ({ name: x.name, equipment: x.equipment, muscles: musOf(x) });
  (() => { // convert saved data from the single-muscle format, once, without losing anything
    let ex = false, en = false;
    exercises.forEach((x) => { if (!Array.isArray(x.muscles)) { x.muscles = musOf(x); delete x.muscle; ex = true; } });
    entries.forEach((e) => { if (e.snap && !Array.isArray(e.snap.muscles)) { e.snap.muscles = musOf(e.snap); delete e.snap.muscle; en = true; } });
    if (ex) saveEx();
    if (en) saveEn();
  })();

  let toastT;
  const toast = (msg, ms) => {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), ms || 2400);
  };

  /* ---------- bottom sheet ---------- */
  const sheet = $('#sheet');
  const openSheet = (title, html) => {
    sheet.innerHTML = `<div class="backdrop" data-act="sheet-close"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div><h3>${esc(title)}</h3>${html}</div>`;
    sheet.setAttribute('aria-hidden', 'false');
    document.body.classList.add('locked');
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('open')));
  };
  const closeSheet = () => {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('locked');
    setTimeout(() => { if (!sheet.classList.contains('open')) sheet.innerHTML = ''; }, 320);
  };

  /* ---------- body map ---------- */
  const mapHtml = (pre) => `<div class="map" id="${pre}map"><figure>${BODY.build('f', pre)}<figcaption>Front</figcaption></figure><figure>${BODY.build('b', pre)}<figcaption>Back</figcaption></figure></div>`;

  /* ---------- header ---------- */
  const renderHeader = () => {
    const sub = $('#sub');
    if (ui.tab === 'log') {
      const d = curDate();
      sub.innerHTML = `<div class="datebar"><button class="icon-btn" data-act="date-prev" aria-label="Previous day">${ICON.left}</button>` +
        `<label class="datepill">${ICON.cal}<span>${esc(dayLabel(d))}</span><input type="date" id="dateInput" value="${d}" max="${today()}" aria-label="Choose date"></label>` +
        `<button class="icon-btn" data-act="date-next" aria-label="Next day"${d >= today() ? ' disabled' : ''}>${ICON.right}</button></div>`;
    } else {
      sub.innerHTML = `<div class="pagetitle">${TITLES[ui.tab]}</div>`;
    }
  };

  /* ---------- LOG ---------- */
  const snapW = (n) => Math.round(n * 4) / 4; // typed weights live on a clean 0.25 kg grid (22.25, 22.5, 22.75 …); the +/- buttons step 0.5
  const newer = (a, b) => (a.date !== b.date ? a.date > b.date : a.ts > b.ts);
  // The most recent session of this exercise strictly BEFORE the chosen date. Later or same-day sessions never count.
  const lastEntry = (exId, skipId) => {
    const cd = curDate();
    let best = null;
    for (const e of entries) {
      if (e.exId !== exId || e.id === skipId || e.date >= cd) continue;
      if (!best || newer(e, best)) best = e;
    }
    return best;
  };
  const refEntry = () => (draft && draft.exId ? lastEntry(draft.exId, draft.editingId) : null);
  // Grey placeholder for set i: same set number last time, or its final set if this session has more sets.
  const phFor = (ref, i) => {
    if (!ref || !ref.sets.length) return null;
    const s = ref.sets[i] || ref.sets[ref.sets.length - 1];
    return { reps: String(s.reps), weight: fmtNum(s.weight) };
  };
  // New rows start EMPTY: last session's numbers are shown as placeholders only, never as values.
  const rowsFor = (exId) => {
    const l = lastEntry(exId);
    return Array.from({ length: l ? l.sets.length : 1 }, () => ({ reps: '', weight: '' }));
  };
  const newDraft = () => ({ exId: '', rows: [], editingId: null }); // nothing selected yet: no set rows
  const untouched = () => draft.rows.every((r) => r.reps === '' && r.weight === '');

  const chipsHtml = (x) => x ? `<span class="chip">${esc(x.equipment)}</span>${musOf(x).map((k) => `<span class="chip plain">${esc(MUSCLES[k])}</span>`).join('')}` : '';
  const hintHtml = () => {
    if (!draft.exId) return 'Pick an exercise to start logging your sets.';
    if (draft.editingId) return '';
    const l = lastEntry(draft.exId);
    return l ? `Last session · ${esc(shortDate(l.date))}: ${l.sets.map((s) => s.reps + '×' + fmtNum(s.weight)).join('  ·  ')} kg` : `No session before ${esc(shortDate(curDate()))} yet.`;
  };
  const useLastHtml = () => {
    if (!draft || !draft.exId || draft.editingId || !refEntry()) return '';
    return draft.rows.some((r) => r.reps === '' || r.weight === '') ? `<button type="button" class="pill s" data-act="use-last">Use last session’s numbers</button>` : '';
  };
  const updateMeta = () => {
    const c = $('#chips'), h = $('#hint'), u = $('#useLastBox');
    if (!c || !h || !u) return;
    c.innerHTML = chipsHtml(exById(draft.exId));
    h.innerHTML = hintHtml();
    u.innerHTML = useLastHtml();
  };
  const updateUseLast = () => { const u = $('#useLastBox'); if (u) u.innerHTML = useLastHtml(); };
  // Date changed: refresh the grey numbers (and row count) unless the user has already typed something.
  const onLogDateChange = () => {
    renderHeader();
    if (draft && draft.exId && !draft.editingId && untouched()) { draft.rows = rowsFor(draft.exId); saveUi(); }
    if ($('#setsBox')) { updateMeta(); renderSets(); }
    renderDayList();
  };

  function renderLog() {
    const v = $('#view-log');
    const list = sortedEx();
    if (!list.length) {
      v.innerHTML = `<div class="card empty" style="margin-top:12px"><b>No exercises yet</b>Create your first exercise, then come back here to log your sets.<button class="btn primary" data-act="tab" data-tab="exercises">Create an Exercise</button></div>`;
      return;
    }
    if (!draft || (draft.exId && !exById(draft.exId))) { draft = newDraft(); saveUi(); }
    if (draft.editingId && !entries.some((e) => e.id === draft.editingId)) draft.editingId = null;
    const x = draft.exId ? exById(draft.exId) : null;
    v.innerHTML =
      (draft.editingId ? `<div class="banner"><span>Editing a saved entry</span><button data-act="cancel-edit">Cancel</button></div>` : '') +
      `<div class="card"><label class="lbl" for="exSelect">Exercise</label>` +
      `<div class="select-wrap"><select id="exSelect"${x ? '' : ' class="unset"'}><option value="" disabled${x ? '' : ' selected'}>Select an exercise…</option>${list.map((e) => `<option value="${e.id}"${x && e.id === draft.exId ? ' selected' : ''}>${esc(exLabel(e))}</option>`).join('')}</select></div>` +
      `<div class="chips" id="chips">${chipsHtml(x)}</div><div class="hint" id="hint" style="margin-bottom:0">${hintHtml()}</div><div class="ul" id="useLastBox">${useLastHtml()}</div></div>` +
      (x ? `<div class="card mt"><div class="sethead"><span>Set</span><span>Reps</span><span>Weight (kg)</span><span></span></div><div id="setsBox"></div>` +
        `<button class="btn ghost sm" data-act="add-set" style="margin-top:12px">${ICON.plus} Add Set</button></div>` +
        `<button class="btn primary" id="saveBtn" data-act="save-entry" style="margin-top:16px">${draft.editingId ? 'Update Exercise Entry' : 'Save Exercise Entry'}</button>` : '') +
      `<div id="dayList"></div>`;
    renderSets();
    renderDayList();
  }
  function renderSets() {
    const b = $('#setsBox');
    if (!b) return;
    const many = draft.rows.length > 1;
    const ref = refEntry();
    b.innerHTML = draft.rows.map((r, i) => {
      const ph = phFor(ref, i);
      return `<div class="setrow" data-i="${i}"><div class="snum">${i + 1}</div>` +
      `<input class="cell rep" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="${ph ? esc(ph.reps) : '–'}" value="${esc(r.reps)}" aria-label="Set ${i + 1} reps${ph ? ', last session ' + esc(ph.reps) : ''}" autocomplete="off">` +
      `<div class="wt"><button type="button" class="wstep" data-dir="-1" aria-label="Decrease weight by 0.5 kg">${ICON.minus}</button>` +
      `<input class="cell wval" type="text" inputmode="decimal" placeholder="${ph ? esc(ph.weight) : '–'}" value="${esc(r.weight)}" aria-label="Set ${i + 1} weight in kg${ph ? ', last session ' + esc(ph.weight) : ''}" autocomplete="off">` +
      `<button type="button" class="wstep" data-dir="1" aria-label="Increase weight by 0.5 kg">${ICON.plus}</button></div>` +
      (many ? `<button type="button" class="rm" data-act="rm-set" data-i="${i}" aria-label="Remove set ${i + 1}">×</button>` : '<span></span>') + `</div>`;
    }).join('');
  }
  function entryCard(e) {
    const x = info(e), live = !!exById(e.exId);
    return `<div class="card"><div class="ehead"><div class="grow"><div class="t">${esc(x.name)}${live ? '' : '<span class="chip arch">Deleted</span>'}</div><div class="s">${esc(metaLine(x))}</div></div>` +
      (live ? `<button class="icon-btn" data-act="entry-edit" data-id="${e.id}" aria-label="Edit entry">${ICON.edit}</button>` : '') +
      `<button class="icon-btn danger" data-act="entry-del" data-id="${e.id}" aria-label="Delete entry">${ICON.trash}</button></div>` +
      e.sets.map((s, i) => `<div class="srow"><span class="n">${i + 1}</span><span>${s.reps} reps</span><span>${fmtNum(s.weight)} kg</span></div>`).join('') +
      `<div class="s" style="margin-top:8px">Volume ${fmtVol(setsVol(e.sets))} kg</div></div>`;
  }
  function renderDayList() {
    const b = $('#dayList');
    if (!b) return;
    const d = curDate();
    const list = entries.filter((e) => e.date === d).sort((a, c) => a.ts - c.ts);
    if (!list.length) { b.innerHTML = ''; return; }
    const vol = list.reduce((s, e) => s + setsVol(e.sets), 0);
    b.innerHTML = `<div class="gh"><b>${esc(dayLabel(d))}</b><span>${list.length} exercise${list.length > 1 ? 's' : ''} · ${fmtVol(vol)} kg</span></div><div class="stack">${list.map(entryCard).join('')}</div>`;
  }

  function bumpWeight(i, dir) {
    const r = draft.rows[i];
    if (!r) return;
    let base = parseNum(r.weight);
    if (isNaN(base)) { const ph = phFor(refEntry(), i); base = ph ? parseNum(ph.weight) : 0; }
    const v = Math.min(999, Math.max(0, snapW(base) + dir * 0.5));
    r.weight = fmtNum(v);
    const inp = $(`.setrow[data-i="${i}"] .wval`);
    if (inp) { inp.value = r.weight; inp.classList.remove('bad'); }
    saveUi();
    updateUseLast();
  }

  function saveEntry() {
    if (!draft || !draft.exId) return;
    const x = exById(draft.exId);
    if (!x) return;
    const sets = [];
    const ref = refEntry();
    let bad = false;
    $$('.setrow').forEach((row, i) => {
      const r = draft.rows[i];
      const rep = $('.rep', row), wv = $('.wval', row);
      rep.classList.remove('bad'); wv.classList.remove('bad');
      const repsBlank = r.reps.trim() === '', wBlank = r.weight.trim() === '';
      if (repsBlank && wBlank) return; // untouched row (grey placeholders only): not saved
      let ok = true;
      const reps = parseNum(r.reps);
      if (!(Number.isInteger(reps) && reps >= 1 && reps <= 999)) { rep.classList.add('bad'); ok = false; }
      let w = 0;
      if (wBlank) {
        // no history = bodyweight-style set (0 kg); with a grey number showing it must be confirmed or typed
        if (phFor(ref, i)) { wv.classList.add('bad'); ok = false; }
      } else {
        w = parseNum(r.weight);
        if (!(w >= 0 && w <= 999)) { wv.classList.add('bad'); ok = false; } else { w = snapW(w); r.weight = fmtNum(w); wv.value = r.weight; }
      }
      if (ok) sets.push({ reps, weight: w }); else bad = true;
    });
    if (bad) { toast('Enter or confirm the highlighted fields — grey numbers are last session’s.'); return; }
    if (!sets.length) { toast('Enter today’s numbers first — grey ones are from last session.'); return; }
    if (draft.editingId) {
      const e = entries.find((n) => n.id === draft.editingId);
      if (e) { e.exId = x.id; e.date = curDate(); e.sets = sets; e.snap = snapOf(x); }
      draft.editingId = null;
      toast('Entry updated');
    } else {
      entries.push({ id: uid(), exId: x.id, date: curDate(), ts: Date.now(), sets, snap: snapOf(x) });
      toast(`Saved · ${x.name} · ${dayLabel(curDate())}`);
    }
    saveEn();
    draft = newDraft(); // back to "Select an exercise…" with no set rows
    saveUi();
    renderLog();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- EXERCISES ---------- */
  function renderExercises() {
    const v = $('#view-exercises');
    const list = sortedEx();
    const editing = !!form.id;
    v.innerHTML =
      `<div class="card"><h2 class="formtitle">${editing ? 'Edit Exercise' : 'New Exercise'}</h2>` +
      `<label class="lbl" for="f-name">Exercise Name</label><input class="field" id="f-name" maxlength="40" autocomplete="off" placeholder="e.g. Hip Thrust" value="${esc(form.name)}">` +
      `<div class="fld"><span class="lbl">Machine / Equipment Type</span><div class="pills">${EQUIP.map((q) => `<button type="button" class="pill" data-act="eq" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>` +
      `<div class="fld"><span class="lbl">Target Muscle Groups</span><div class="pick">${mapHtml('x')}</div>` +
      `<div class="info" id="musLabel"></div>` +
      `<div class="mchips">${MUSCLE_KEYS.map((k) => `<button type="button" class="pill s" data-act="mus" data-v="${k}">${esc(MUSCLES[k])}</button>`).join('')}</div></div>` +
      `<div class="err" id="f-err"></div>` +
      `<div class="btns">${editing ? '<button class="btn ghost" data-act="ex-cancel">Cancel</button>' : ''}<button class="btn primary" data-act="ex-save">${editing ? 'Save Changes' : 'Save Exercise'}</button></div></div>` +
      `<h2 class="sec">Your Exercises${list.length ? ' (' + list.length + ')' : ''}</h2>` +
      (list.length
        ? `<div class="card">${list.map((x) => `<div class="row"><div class="grow"><div class="t">${esc(x.name)}</div><div class="s">${esc(metaLine(x))}</div></div>` +
          `<button class="icon-btn" data-act="ex-edit" data-id="${x.id}" aria-label="Edit ${esc(x.name)}">${ICON.edit}</button>` +
          `<button class="icon-btn danger" data-act="ex-del" data-id="${x.id}" aria-label="Delete ${esc(x.name)}">${ICON.trash}</button></div>`).join('')}</div>`
        : `<div class="card empty"><b>Nothing here yet</b>Exercises you create will appear here, in alphabetical order.</div>`);
    paintForm();
  }
  function paintForm() {
    $$('#view-exercises [data-act=eq]').forEach((b) => b.classList.toggle('on', b.dataset.v === form.equipment));
    $$('#view-exercises [data-act=mus]').forEach((b) => { const on = form.muscles.includes(b.dataset.v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $$('#view-exercises .m').forEach((p) => p.classList.toggle('on', form.muscles.includes(p.dataset.muscle)));
    const l = $('#musLabel');
    if (l) l.textContent = form.muscles.length ? musText(form) : 'Tap one or more muscles on the body, or pick below';
  }
  function toggleMuscle(k) {
    form.muscles = form.muscles.includes(k) ? form.muscles.filter((q) => q !== k) : MUSCLE_KEYS.filter((q) => q === k || form.muscles.includes(q));
    const e = $('#f-err'); if (e) e.textContent = '';
    paintForm();
  }
  function saveExercise() {
    const name = form.name.replace(/\s+/g, ' ').trim();
    const err = $('#f-err');
    if (!name) { err.textContent = 'Please enter a name.'; return; }
    if (!form.equipment) { err.textContent = 'Please choose an equipment type.'; return; }
    if (!form.muscles.length) { err.textContent = 'Please choose at least one target muscle.'; return; }
    const dup = exercises.some((e) => e.id !== form.id && e.name.toLowerCase() === name.toLowerCase() && e.equipment === form.equipment);
    if (dup) { err.textContent = 'You already have this exercise with the same equipment.'; return; }
    if (form.id) {
      const x = exById(form.id);
      x.name = name; x.equipment = form.equipment; x.muscles = musOf(form); delete x.muscle;
      entries.forEach((e) => { if (e.exId === x.id) e.snap = snapOf(x); });
      saveEn();
      toast('Exercise updated');
    } else {
      exercises.push({ id: uid(), name, equipment: form.equipment, muscles: musOf(form) });
      toast('Added · ' + name);
    }
    saveEx();
    form = { id: null, name: '', equipment: '', muscles: [] };
    renderExercises();
  }
  function deleteExerciseSheet(id) {
    const x = exById(id);
    if (!x) return;
    const n = entries.filter((e) => e.exId === id).length;
    openSheet(`Delete ${x.name}?`,
      (n ? `<p>${n} logged entr${n > 1 ? 'ies use' : 'y uses'} this exercise. By default they stay in your Calendar and Analytics.</p>` +
        `<label class="check"><input type="checkbox" id="alsoDel"> Also delete ${n} logged entr${n > 1 ? 'ies' : 'y'}</label>`
        : '<p>This exercise has no logged history. This can’t be undone.</p>') +
      `<div class="btns"><button class="btn ghost" data-act="sheet-close">Keep</button><button class="btn danger" data-act="ex-del-ok" data-id="${x.id}">Delete</button></div>`);
  }

  /* ---------- CALENDAR ---------- */
  function renderCalendar() {
    const v = $('#view-calendar');
    if (!cal) { const n = new Date(); cal = { y: n.getFullYear(), m: n.getMonth(), sel: today() }; }
    const has = {};
    entries.forEach((e) => { has[e.date] = true; });
    const first = new Date(cal.y, cal.m, 1);
    const offset = (first.getDay() + 6) % 7;
    const count = new Date(cal.y, cal.m + 1, 0).getDate();
    const t = today();
    let cells = '';
    for (let i = 0; i < offset; i++) cells += '<span class="day blank"></span>';
    for (let d = 1; d <= count; d++) {
      const ds = `${cal.y}-${pad(cal.m + 1)}-${pad(d)}`;
      const cls = ['day', has[ds] ? 'has' : '', ds === t ? 'today' : '', ds > t ? 'future' : '', ds === cal.sel ? 'sel' : ''].filter(Boolean).join(' ');
      cells += `<button class="${cls}" data-act="cal-day" data-d="${ds}" aria-pressed="${ds === cal.sel}" aria-label="${esc(longDay(ds))}${has[ds] ? ', workout logged' : ''}">${d}</button>`;
    }
    v.innerHTML =
      `<div class="card"><div class="calhead"><button class="icon-btn" data-act="cal-prev" aria-label="Previous month">${ICON.left}</button>` +
      `<button class="mt-btn" data-act="cal-today" aria-label="Jump to this month">${MON[cal.m]} ${cal.y}</button>` +
      `<button class="icon-btn" data-act="cal-next" aria-label="Next month">${ICON.right}</button></div>` +
      `<div class="dow">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((c) => `<span>${c}</span>`).join('')}</div><div class="days">${cells}</div></div>` +
      `<div id="dayDetail"></div>`;
    renderDayDetail();
  }
  function renderDayDetail() {
    const b = $('#dayDetail');
    if (!b || !cal.sel) return;
    const d = cal.sel;
    const list = entries.filter((e) => e.date === d).sort((a, c) => a.ts - c.ts);
    if (!list.length) {
      b.innerHTML = `<div class="gh"><b>${esc(longDay(d))}</b></div><div class="card empty" style="padding:26px 18px">No workout logged on this day.` +
        (d <= today() ? `<button class="btn primary sm" data-act="cal-log" data-d="${d}">Log a Workout</button>` : '') + `</div>`;
      return;
    }
    const trained = {};
    let sets = 0, vol = 0;
    list.forEach((e) => { musOf(info(e)).forEach((m) => { trained[m] = true; }); sets += e.sets.length; vol += setsVol(e.sets); });
    b.innerHTML =
      `<div class="gh"><b>${esc(longDay(d))}</b><span>${sets} sets · ${fmtVol(vol)} kg</span></div>` +
      `<div class="card">${mapHtml('c')}<div class="mchips">${MUSCLE_KEYS.filter((k) => trained[k]).map((k) => `<span class="chip">${esc(MUSCLES[k])}</span>`).join('')}</div></div>` +
      `<div class="stack mt">${list.map(entryCard).join('')}</div>` +
      (d <= today() ? `<button class="btn ghost mt" data-act="cal-log" data-d="${d}">${ICON.plus} Add to this day</button>` : '');
    $$('#cmap .m').forEach((p) => p.classList.toggle('on', !!trained[p.dataset.muscle]));
  }

  /* ---------- ANALYTICS ---------- */
  const fmtLong = (s) => { const d = parseD(s); return `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
  const rangeLabel = (a, b) => {
    const ya = a.slice(0, 4), yb = b.slice(0, 4), cy = String(new Date().getFullYear());
    if (a === b) return fmtLong(a);
    if (ya === yb && ya === cy) return `${shortDate(a)} – ${shortDate(b)}`;
    if (ya === yb) return `${shortDate(a)} – ${shortDate(b)}, ${ya}`;
    return `${fmtLong(a)} – ${fmtLong(b)}`;
  };
  const isoOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  // The period that drives the summary cards and the heatmap (null = everything).
  function period() {
    const t = today();
    if (ui.anRange === 'all') return null;
    if (ui.anRange === 'week') {
      const from = shift(t, -((parseD(t).getDay() + 6) % 7) + 7 * ui.anOff); // weeks start on Monday
      return { from, to: shift(from, 6) };
    }
    if (ui.anRange === 'month') {
      const n = new Date(), d = new Date(n.getFullYear(), n.getMonth() + ui.anOff, 1);
      return { from: dstr(d), to: dstr(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
    }
    let f = isoOk(ui.anFrom) ? ui.anFrom : t;
    if (f > t) f = t;
    let e = ui.anCMode === 'day' ? f : (isoOk(ui.anTo) ? ui.anTo : f);
    if (e > t) e = t;
    if (e < f) e = f;
    return { from: f, to: e };
  }
  const MODES = [['week', 'Week'], ['month', 'Month'], ['all', 'All Time'], ['custom', 'Custom']];
  const dpick = (id, cap, val) => `<label class="dpick"><small>${cap}</small><b>${esc(fmtLong(val))}</b><input type="date" id="${id}" value="${val}" max="${today()}" aria-label="${cap} date"></label>`;
  function periodHtml(per, earliest) {
    let h = `<div class="seg" role="tablist" aria-label="Period">${MODES.map((m) => `<button class="pill${ui.anRange === m[0] ? ' on' : ''}" role="tab" aria-selected="${ui.anRange === m[0]}" data-act="an-range" data-r="${m[0]}">${m[1]}</button>`).join('')}</div>`;
    if (ui.anRange === 'week' || ui.anRange === 'month') {
      const wk = ui.anRange === 'week', n = -ui.anOff;
      const label = wk ? rangeLabel(per.from, per.to) : parseD(per.from).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const cap = n === 0 ? `This ${ui.anRange}` : n === 1 ? `Last ${ui.anRange}` : `${n} ${ui.anRange}s ago`;
      h += `<div class="pnav"><button class="icon-btn" data-act="an-prev" aria-label="Previous ${ui.anRange}"${!earliest || earliest >= per.from ? ' disabled' : ''}>${ICON.left}</button>` +
        `<button class="plabel" data-act="an-now" aria-label="${esc(label)}. Jump to this ${ui.anRange}"><b>${esc(label)}</b><span>${cap}</span></button>` +
        `<button class="icon-btn" data-act="an-next" aria-label="Next ${ui.anRange}"${ui.anOff >= 0 ? ' disabled' : ''}>${ICON.right}</button></div>`;
    } else if (ui.anRange === 'all') {
      h += `<div class="pnav"><div class="plabel"><b>All Time</b><span>${earliest ? 'Since ' + esc(fmtLong(earliest)) : 'Nothing logged yet'}</span></div></div>`;
    } else {
      const day = ui.anCMode === 'day';
      const nd = Math.round((parseD(per.to) - parseD(per.from)) / 864e5) + 1;
      h += `<div class="seg two"><button class="pill s${day ? ' on' : ''}" data-act="an-cmode" data-m="day">Single day</button><button class="pill s${day ? '' : ' on'}" data-act="an-cmode" data-m="range">Date range</button></div>` +
        `<div class="dprow">${day ? dpick('anDay', 'Date', per.from) : dpick('anFrom', 'Start date', per.from) + dpick('anTo', 'End date', per.to)}</div>` +
        `<div class="pnav"><div class="plabel"><b>${esc(rangeLabel(per.from, per.to))}</b><span>${day ? 'Single day' : nd + ' day' + (nd > 1 ? 's' : '')}</span></div></div>`;
    }
    return h;
  }
  const seriesFor = (id) => {
    const by = {};
    entries.forEach((e) => {
      if (e.exId !== id) return;
      const mx = Math.max(...e.sets.map((s) => s.weight));
      if (by[e.date] == null || mx > by[e.date]) by[e.date] = mx;
    });
    return Object.keys(by).sort().map((d) => ({ d, w: by[d] }));
  };
  const niceStep = (x) => {
    const p = Math.pow(10, Math.floor(Math.log10(x))), f = x / p;
    return Math.max(0.5, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p);
  };

  function renderAnalytics() {
    const v = $('#view-analytics');
    const per = period();
    const es = per ? entries.filter((e) => e.date >= per.from && e.date <= per.to) : entries;
    const earliest = entries.reduce((m, e) => (!m || e.date < m ? e.date : m), null);
    let sets = 0, vol = 0;
    const days = {}, agg = {};
    es.forEach((e) => {
      const w = setsVol(e.sets);
      sets += e.sets.length; vol += w; days[e.date] = 1;
      musOf(info(e)).forEach((m) => { const a = agg[m] || (agg[m] = { sets: 0, vol: 0 }); a.sets += e.sets.length; a.vol += w; });
    });
    const worked = Object.keys(agg).sort((a, b) => agg[b].sets - agg[a].sets);
    const max = worked.length ? agg[worked[0]].sets : 1;

    const names = {};
    entries.slice().sort((a, b) => a.ts - b.ts).forEach((e) => { names[e.exId] = info(e).name; });
    const ids = Object.keys(names).sort((a, b) => cmp(names[a], names[b]));
    if (!ids.includes(ui.anEx)) ui.anEx = ids[0] || null;

    v.innerHTML =
      periodHtml(per, earliest) +
      `<div class="stats"><div class="card stat"><b>${Object.keys(days).length}</b><span>Workouts</span></div>` +
      `<div class="card stat"><b>${sets}</b><span>Total Sets</span></div>` +
      `<div class="card stat"><b>${fmtVol(vol)}</b><span>Volume (kg)</span></div></div>` +

      `<h2 class="sec">Body Heatmap</h2><p class="sub">Muscles trained in the selected period, by number of sets. An exercise counts toward every muscle it targets.</p>` +
      `<div class="card">${mapHtml('a')}<div class="info" id="info">${worked.length ? 'Tap a muscle for details' : 'No sets logged in this period'}</div>` +
      `<div class="legend">Fewer sets <i></i> More sets</div></div>` +
      (worked.length ? `<div class="card mt">${worked.map((k) => `<div class="mrow"><div class="top"><div>${esc(MUSCLES[k])}</div><span>${agg[k].sets} sets</span></div><div class="s">Volume ${fmtVol(agg[k].vol)} kg</div><div class="bar"><i style="width:${Math.max(6, Math.round(100 * agg[k].sets / max))}%"></i></div></div>`).join('')}</div>` : '') +

      `<h2 class="sec">Exercise Progress</h2><p class="sub">Maximum weight lifted per day.</p>` +
      `<div class="card">` + (ids.length
        ? `<div class="select-wrap"><select id="an-ex" aria-label="Exercise">${ids.map((id) => `<option value="${id}"${id === ui.anEx ? ' selected' : ''}>${esc(names[id])}</option>`).join('')}</select></div>` +
          `<div class="ch-info" id="chartInfo" style="margin-top:14px"></div><div id="chartBox"></div><div id="chartMini"></div><div class="dl" id="chartList"></div>`
        : `<div class="empty" style="padding:20px 6px">Log a few workouts to see your progress here.</div>`) + `</div>` +

      `<div class="btnrow"><button class="btn ghost" data-act="csv">Export CSV Data</button><button class="btn ghost" data-act="csv-import">Import CSV Data</button></div>` +
      `<p class="hint" style="margin-top:12px;text-align:center">Export saves a backup. Import merges a SOMA backup into this device without creating duplicates.</p>`;

    $$('#amap .m').forEach((p) => {
      const a = agg[p.dataset.muscle];
      if (a) { p.classList.add('on'); p.style.fillOpacity = (0.32 + 0.68 * a.sets / max).toFixed(2); }
    });
    v._agg = agg;
    if (ids.length) drawChart(null);
  }

  function drawChart(sel) {
    const pts = chartPts = seriesFor(ui.anEx);
    const box = $('#chartBox');
    if (!box || !pts.length) return;
    if (sel == null || sel >= pts.length) sel = pts.length - 1;
    const W = 340, H = 220, L = 40, R = 16, T = 14, B = 30;
    const ws = pts.map((p) => p.w);
    let lo = Math.min(...ws), hi = Math.max(...ws);
    if (hi === lo) { lo = Math.max(0, lo - 5); hi += 5; } else { const pd = (hi - lo) * 0.15; lo = Math.max(0, lo - pd); hi += pd; }
    const step = niceStep((hi - lo) / 3);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const t0 = parseD(pts[0].d).getTime(), t1 = parseD(pts[pts.length - 1].d).getTime();
    const X = (p) => (pts.length === 1 || t1 === t0 ? L + (W - L - R) / 2 : L + (W - L - R) * ((parseD(p.d).getTime() - t0) / (t1 - t0)));
    const Y = (w) => T + (H - T - B) * (1 - (w - lo) / (hi - lo));
    let g = '';
    for (let tv = lo; tv <= hi + 1e-9; tv += step) {
      g += `<line class="ch-grid" x1="${L}" x2="${W - R}" y1="${Y(tv).toFixed(1)}" y2="${Y(tv).toFixed(1)}"/><text class="ch-txt" x="${L - 8}" y="${(Y(tv) + 3.5).toFixed(1)}" text-anchor="end">${fmtNum(tv)}</text>`;
    }
    const path = pts.map((p, i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ',' + Y(p.w).toFixed(1)).join(' ');
    const dots = pts.map((p, i) => i === sel
      ? `<circle class="ch-halo" cx="${X(p).toFixed(1)}" cy="${Y(p.w).toFixed(1)}" r="12"/><circle class="ch-sel" cx="${X(p).toFixed(1)}" cy="${Y(p.w).toFixed(1)}" r="5.5"/>`
      : `<circle class="ch-dot" cx="${X(p).toFixed(1)}" cy="${Y(p.w).toFixed(1)}" r="4.5"/>`).join('');
    const xl = pts.length === 1
      ? `<text class="ch-txt" x="${X(pts[0]).toFixed(1)}" y="${H - 8}" text-anchor="middle">${shortDate(pts[0].d)}</text>`
      : `<text class="ch-txt" x="${L}" y="${H - 8}" text-anchor="start">${shortDate(pts[0].d)}</text><text class="ch-txt" x="${W - R}" y="${H - 8}" text-anchor="end">${shortDate(pts[pts.length - 1].d)}</text>`;
    box.innerHTML = `<svg id="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Maximum weight over time for ${esc(info({ exId: ui.anEx, snap: null }).name)}">${g}<path class="ch-line" d="${path}"/>${dots}${xl}</svg>`;
    const p = pts[sel];
    $('#chartInfo').textContent = `${shortDate(p.d)} · ${fmtNum(p.w)} kg`;
    const best = Math.max(...ws), latest = pts[pts.length - 1].w, diff = Math.round((latest - pts[0].w) * 100) / 100;
    $('#chartMini').innerHTML = `<div class="mini"><div><b>${fmtNum(best)} kg</b><span>Best</span></div><div><b>${fmtNum(latest)} kg</b><span>Latest</span></div><div><b>${diff > 0 ? '+' : ''}${fmtNum(diff)} kg</b><span>Change</span></div></div>`;
    $('#chartList').innerHTML = pts.slice(-6).reverse().map((q) => `<div class="srow"><span>${esc(dayLabel(q.d))}</span><span>${fmtNum(q.w)} kg</span></div>`).join('');
  }

  const csvCell = (v) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  function exportCsv() {
    if (!entries.length) { toast('Nothing to export yet.'); return; }
    const rows = [['Date', 'Exercise', 'Equipment', 'Target Muscles', 'Set', 'Reps', 'Weight (kg)', 'Volume (kg)']];
    entries.slice().sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1)).forEach((e) => {
      const x = info(e);
      e.sets.forEach((s, i) => rows.push([e.date, x.name, x.equipment, musText(x), i + 1, s.reps, fmtNum(s.weight), fmtNum(s.reps * s.weight)]));
    });
    const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const name = 'soma-export-' + today() + '.csv';
    try {
      const file = new File([csv], name, { type: 'text/csv' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'SOMA export' }).catch(() => {});
        return;
      }
    } catch (e) {}
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('CSV exported');
  }

  /* ---------- CSV import ---------- */
  function parseCsv(text, delim) {
    const rows = [];
    let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; rows.push(row); row = []; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
  }
  const MUS_BY_LABEL = {};
  MUSCLE_KEYS.forEach((k) => { MUS_BY_LABEL[MUSCLES[k].toLowerCase()] = k; MUS_BY_LABEL[k] = k; });
  const parseMuscles = (txt) => MUSCLE_KEYS.filter((k) => txt.split(/\s*[\/;|,]\s*/).some((t) => MUS_BY_LABEL[t.trim().toLowerCase()] === k));
  const unguard = (v) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v); // undo the export's formula-injection guard
  function normDate(v) {
    v = String(v || '').trim();
    let y, m, d, a;
    if ((a = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { y = +a[1]; m = +a[2]; d = +a[3]; }
    else if ((a = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/))) { y = +a[3]; m = +a[2]; d = +a[1]; }
    else return null;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
  }

  // Merge a SOMA CSV into the app. Returns a summary (or {error}); nothing is written unless the file is valid.
  function importCsv(text) {
    text = text.replace(/^\uFEFF/, '');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = parseCsv(text, delim);
    if (rows.length < 2) return { error: 'empty' };
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const col = (fn) => head.findIndex(fn);
    const ix = {
      date: col((h) => h === 'date'), ex: col((h) => h === 'exercise'), eq: col((h) => h === 'equipment'),
      mus: col((h) => h.startsWith('target muscle')), set: col((h) => h === 'set'),
      reps: col((h) => h === 'reps'), w: col((h) => h.startsWith('weight'))
    };
    if (ix.date < 0 || ix.ex < 0 || ix.reps < 0 || ix.w < 0) return { error: 'format' };

    // 1. rows -> entries (one row per set; the set number restarting begins a new entry)
    const groups = [];
    let cur = null, prevSet = 0, bad = 0;
    rows.slice(1).forEach((r) => {
      const get = (i) => (i >= 0 && i < r.length ? r[i] : '');
      const date = normDate(get(ix.date));
      const name = unguard(get(ix.ex)).replace(/\s+/g, ' ').trim().slice(0, 40);
      const reps = parseNum(get(ix.reps));
      const wRaw = String(get(ix.w)).trim();
      const w = wRaw === '' ? 0 : parseNum(wRaw);
      if (!date || !name || !Number.isInteger(reps) || reps < 1 || reps > 999 || !(w >= 0 && w <= 999)) { bad++; return; }
      const equip = unguard(get(ix.eq)).trim();
      const set = parseInt(get(ix.set), 10);
      const key = date + '|' + name.toLowerCase() + '|' + equip.toLowerCase();
      if (!cur || cur.key !== key || (!isNaN(set) && set <= prevSet)) {
        cur = { key, date, name, equip, mus: parseMuscles(unguard(get(ix.mus))), sets: [] };
        groups.push(cur);
      }
      cur.sets.push({ reps, weight: Math.round(w * 100) / 100 });
      prevSet = isNaN(set) ? prevSet + 1 : set;
    });
    if (!groups.length) return { error: bad ? 'rows' : 'empty' };

    // 2. exercises: reuse one with the same name (and equipment), otherwise create it
    const newEx = [], newEn = [];
    let noMuscle = 0;
    const findEx = (g) => {
      const all = exercises.concat(newEx), n = g.name.toLowerCase();
      return all.find((x) => x.name.toLowerCase() === n && x.equipment.toLowerCase() === g.equip.toLowerCase()) ||
        (g.equip === '' ? all.find((x) => x.name.toLowerCase() === n) : null);
    };
    // 3. entries: skip ones already on this device (same exercise, date and sets), so re-importing never duplicates
    const sigOf = (exId, date, sets) => exId + '|' + date + '|' + sets.map((t) => t.reps + 'x' + t.weight).join(',');
    const have = {};
    entries.forEach((e) => { const k = sigOf(e.exId, e.date, e.sets); have[k] = (have[k] || 0) + 1; });
    const ord = {};
    let skipped = 0;
    groups.forEach((g) => {
      let x = findEx(g);
      if (!x) {
        x = { id: uid(), name: g.name, equipment: EQUIP.find((q) => q.toLowerCase() === g.equip.toLowerCase()) || g.equip.slice(0, 24) || 'Machine', muscles: g.mus };
        if (!x.muscles.length) noMuscle++;
        newEx.push(x);
      }
      ord[g.date] = (ord[g.date] || 0) + 1;
      const k = sigOf(x.id, g.date, g.sets);
      if (have[k] > 0) { have[k]--; skipped++; return; }
      newEn.push({ id: uid(), exId: x.id, date: g.date, ts: parseD(g.date).getTime() + 12 * 3600000 + ord[g.date] * 1000, sets: g.sets, snap: snapOf(x) });
    });

    // 4. commit
    if (newEx.length) { exercises.push(...newEx); saveEx(); }
    if (newEn.length) { entries.push(...newEn); saveEn(); }
    const days = {};
    newEn.forEach((e) => { days[e.date] = 1; });
    return { workouts: Object.keys(days).length, entries: newEn.length, sets: newEn.reduce((n, e) => n + e.sets.length, 0), newEx: newEx.length, noMuscle, skipped, bad };
  }

  function showImportResult(r) {
    const row = (a, b) => `<div class="srow"><span>${a}</span><span>${b}</span></div>`;
    const lines = [];
    if (r.entries) { lines.push(row('Exercise entries', r.entries)); lines.push(row('Sets', r.sets)); }
    if (r.newEx) lines.push(row('New exercises added', r.newEx));
    if (r.skipped) lines.push(row('Already here (skipped)', r.skipped));
    if (r.bad) lines.push(row('Rows that couldn’t be read', r.bad));
    openSheet(r.workouts ? `Imported ${r.workouts} workout${r.workouts > 1 ? 's' : ''}` : 'Nothing new to import',
      (r.workouts ? '' : '<p>Everything in this file is already in SOMA.</p>') +
      (lines.length ? `<div class="dl" style="margin:0 0 6px">${lines.join('')}</div>` : '') +
      (r.noMuscle ? `<p style="margin-top:10px">${r.noMuscle} imported exercise${r.noMuscle > 1 ? 's have' : ' has'} no target muscle. Set ${r.noMuscle > 1 ? 'them' : 'it'} in Exercises to light up the body map.</p>` : '') +
      `<div class="btns"><button class="btn primary" data-act="sheet-close">Done</button></div>`);
  }
  function handleCsvFile(file) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast('That file is too large to be a SOMA export.', 4000); return; }
    const reader = new FileReader();
    reader.onerror = () => toast('Couldn’t read that file.', 4000);
    reader.onload = () => {
      let r;
      try { r = importCsv(String(reader.result || '')); } catch (e) { r = { error: 'format' }; }
      if (r.error) { toast(r.error === 'rows' ? 'No readable workout rows in that file.' : 'That doesn’t look like a SOMA CSV export.', 4500); return; }
      showImportResult(r);
      if (ui.tab === 'analytics') renderAnalytics();
    };
    reader.readAsText(file);
  }

  /* ---------- navigation ---------- */
  const renderers = { log: renderLog, exercises: renderExercises, calendar: renderCalendar, analytics: renderAnalytics };
  function setTab(t) {
    ui.tab = t; saveUi();
    $$('.view').forEach((v) => {
      const k = v.id.slice(5);
      v.classList.toggle('active', k === t);
      if (k !== t) v.innerHTML = ''; // only the visible view exists, so SVG ids never collide
    });
    $$('.tab').forEach((b) => { if (b.dataset.tab === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (t === 'log' && draft && !draft.editingId && (!draft.exId || untouched())) { draft = null; saveUi(); }
    renderHeader();
    renderers[t]();
    window.scrollTo(0, 0);
  }
  const refresh = () => renderers[ui.tab]();

  /* ---------- events ---------- */
  const actions = {
    tab: (t) => setTab(t.dataset.tab),
    'sheet-close': closeSheet,
    'date-prev': () => { logDate = shift(curDate(), -1); onLogDateChange(); },
    'date-next': () => { if (curDate() < today()) { const n = shift(curDate(), 1); logDate = n === today() ? null : n; onLogDateChange(); } },
    'add-set': () => {
      if (!draft || !draft.rows.length) return;
      const last = draft.rows[draft.rows.length - 1];
      draft.rows.push({ reps: last.reps, weight: last.weight });
      saveUi(); renderSets(); updateUseLast();
      const inputs = $$('.setrow .rep');
      if (inputs.length) inputs[inputs.length - 1].focus();
    },
    'rm-set': (t) => { draft.rows.splice(+t.dataset.i, 1); if (!draft.rows.length) draft.rows.push({ reps: '', weight: '' }); saveUi(); renderSets(); updateUseLast(); },
    'use-last': () => {
      const ref = refEntry();
      if (!ref) return;
      draft.rows.forEach((r, i) => {
        const ph = phFor(ref, i);
        if (!ph) return;
        if (r.reps === '') r.reps = ph.reps;
        if (r.weight === '') r.weight = ph.weight;
      });
      saveUi(); renderSets(); updateUseLast();
    },
    'save-entry': saveEntry,
    'cancel-edit': () => { draft = null; saveUi(); renderLog(); },
    'entry-edit': (t) => {
      const e = entries.find((n) => n.id === t.dataset.id);
      if (!e || !exById(e.exId)) return;
      draft = { exId: e.exId, rows: e.sets.map((s) => ({ reps: String(s.reps), weight: fmtNum(s.weight) })), editingId: e.id };
      logDate = e.date === today() ? null : e.date;
      setTab('log');
    },
    'entry-del': (t) => {
      const e = entries.find((n) => n.id === t.dataset.id);
      if (!e) return;
      openSheet('Delete this entry?', `<p>${esc(info(e).name)} · ${e.sets.length} set${e.sets.length > 1 ? 's' : ''} on ${esc(dayLabel(e.date))}. This can’t be undone.</p>` +
        `<div class="btns"><button class="btn ghost" data-act="sheet-close">Keep</button><button class="btn danger" data-act="entry-del-ok" data-id="${e.id}">Delete</button></div>`);
    },
    'entry-del-ok': (t) => {
      entries = entries.filter((e) => e.id !== t.dataset.id);
      if (draft && draft.editingId === t.dataset.id) { draft.editingId = null; saveUi(); }
      saveEn(); closeSheet(); refresh(); toast('Entry deleted');
    },
    eq: (t) => { form.equipment = t.dataset.v; paintForm(); },
    mus: (t) => { toggleMuscle(t.dataset.v); },
    'ex-save': saveExercise,
    'ex-cancel': () => { form = { id: null, name: '', equipment: '', muscles: [] }; renderExercises(); },
    'ex-edit': (t) => {
      const x = exById(t.dataset.id);
      if (!x) return;
      form = { id: x.id, name: x.name, equipment: x.equipment, muscles: musOf(x) };
      renderExercises();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    'ex-del': (t) => deleteExerciseSheet(t.dataset.id),
    'ex-del-ok': (t) => {
      const id = t.dataset.id, also = $('#alsoDel');
      if (also && also.checked) entries = entries.filter((e) => e.exId !== id);
      exercises = exercises.filter((e) => e.id !== id);
      if (draft && draft.exId === id) draft = null;
      if (form.id === id) form = { id: null, name: '', equipment: '', muscles: [] };
      saveEx(); saveEn(); saveUi(); closeSheet(); refresh(); toast('Exercise deleted');
    },
    'cal-prev': () => { cal.m--; if (cal.m < 0) { cal.m = 11; cal.y--; } cal.sel = null; renderCalendar(); },
    'cal-next': () => { cal.m++; if (cal.m > 11) { cal.m = 0; cal.y++; } cal.sel = null; renderCalendar(); },
    'cal-today': () => { const n = new Date(); cal = { y: n.getFullYear(), m: n.getMonth(), sel: today() }; renderCalendar(); },
    'cal-day': (t) => { cal.sel = t.dataset.d; renderCalendar(); },
    'cal-log': (t) => {
      const d = t.dataset.d;
      logDate = d === today() ? null : d;
      setTab('log');
    },
    'an-range': (t) => { ui.anRange = t.dataset.r; ui.anOff = 0; saveUi(); renderAnalytics(); },
    'an-prev': () => { ui.anOff--; saveUi(); renderAnalytics(); },
    'an-next': () => { if (ui.anOff < 0) { ui.anOff++; saveUi(); renderAnalytics(); } },
    'an-now': () => { if (ui.anOff !== 0) { ui.anOff = 0; saveUi(); renderAnalytics(); } },
    'an-cmode': (t) => {
      const per = period();
      ui.anCMode = t.dataset.m === 'range' ? 'range' : 'day';
      ui.anFrom = per.from; ui.anTo = per.to;
      saveUi(); renderAnalytics();
    },
    csv: exportCsv,
    'csv-import': () => { const f = $('#csvFile'); if (f) f.click(); }
  };

  document.addEventListener('click', (e) => {
    const m = e.target.closest && e.target.closest('#view-exercises .m');
    if (m) { toggleMuscle(m.dataset.muscle); return; }
    const am = e.target.closest && e.target.closest('#view-analytics .m');
    if (am) {
      const v = $('#view-analytics'), k = am.dataset.muscle, a = (v._agg || {})[k];
      $('#info').textContent = MUSCLES[k] + (a ? ` — ${a.sets} sets · ${fmtVol(a.vol)} kg` : ' — not trained in this range');
      return;
    }
    const ch = e.target.closest && e.target.closest('#chart');
    if (ch && chartPts.length) {
      const r = ch.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 340;
      const t0 = parseD(chartPts[0].d).getTime(), t1 = parseD(chartPts[chartPts.length - 1].d).getTime();
      let best = 0, bd = Infinity;
      chartPts.forEach((p, i) => {
        const px = chartPts.length === 1 || t1 === t0 ? 40 + (340 - 56) / 2 : 40 + (340 - 56) * ((parseD(p.d).getTime() - t0) / (t1 - t0));
        if (Math.abs(px - x) < bd) { bd = Math.abs(px - x); best = i; }
      });
      drawChart(best);
      return;
    }
    const wstep = e.target.closest && e.target.closest('.wstep');
    if (wstep) { if (e.detail === 0) bumpWeight(+wstep.closest('.setrow').dataset.i, +wstep.dataset.dir); return; }
    const t = e.target.closest && e.target.closest('[data-act]');
    if (t && actions[t.dataset.act]) actions[t.dataset.act](t, e);
  });

  // press-and-hold on the weight buttons
  let holdT, holdI;
  const stopHold = () => { clearTimeout(holdT); clearInterval(holdI); };
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('.wstep');
    if (!b) return;
    e.preventDefault();
    const i = +b.closest('.setrow').dataset.i, dir = +b.dataset.dir;
    stopHold();
    bumpWeight(i, dir);
    holdT = setTimeout(() => { holdI = setInterval(() => bumpWeight(i, dir), 90); }, 420);
  });
  ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'contextmenu'].forEach((ev) => document.addEventListener(ev, stopHold, true));
  window.addEventListener('blur', stopHold);

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.classList && el.classList.contains('cell')) {
      const row = el.closest('.setrow'), r = draft && draft.rows[+row.dataset.i];
      if (!r) return;
      if (el.classList.contains('rep')) r.reps = el.value; else r.weight = el.value;
      el.classList.remove('bad');
      saveUi();
      updateUseLast();
    } else if (el.id === 'f-name') {
      form.name = el.value;
    }
  });
  document.addEventListener('focusin', (e) => {
    if (e.target.matches && e.target.matches('.cell')) setTimeout(() => { try { e.target.select(); } catch (x) {} }, 0);
  });
  document.addEventListener('focusout', (e) => {
    if (e.target.matches && e.target.matches('.wval')) {
      const r = draft && draft.rows[+e.target.closest('.setrow').dataset.i], n = parseNum(e.target.value);
      // snap whatever was typed onto the 0.25 kg grid (22.25 stays 22.25, 22.3 → 22.25, 22.1 → 22)
      if (r && !isNaN(n) && n >= 0) { r.weight = fmtNum(Math.min(999, snapW(n))); e.target.value = r.weight; saveUi(); }
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'exSelect') {
      if (!el.value) return;
      if (!draft) draft = newDraft();
      draft.exId = el.value;
      if (!draft.editingId) draft.rows = rowsFor(el.value); // grey numbers come from the session before the chosen date
      saveUi();
      renderLog(); // reveals the set rows
    } else if (el.id === 'dateInput') {
      const v = el.value;
      if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= today()) { logDate = v === today() ? null : v; }
      onLogDateChange();
    } else if (el.id === 'csvFile') {
      const file = el.files && el.files[0];
      handleCsvFile(file);
      el.value = ''; // allow picking the same file again
    } else if (el.id === 'anDay' || el.id === 'anFrom' || el.id === 'anTo') {
      const v = el.value;
      if (isoOk(v) && v <= today()) {
        if (el.id === 'anDay') { ui.anFrom = v; ui.anTo = v; }
        else if (el.id === 'anFrom') { ui.anFrom = v; if (!isoOk(ui.anTo) || ui.anTo < v) ui.anTo = v; }
        else { ui.anTo = v; if (!isoOk(ui.anFrom) || ui.anFrom > v) ui.anFrom = v; }
        saveUi();
      }
      renderAnalytics();
    } else if (el.id === 'an-ex') {
      ui.anEx = el.value; saveUi(); drawChart(null);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheet.classList.contains('open')) closeSheet();
    if (e.key === 'Enter' && e.target.id === 'f-name') saveExercise();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !sheet.classList.contains('open') && !(document.activeElement && /INPUT|SELECT/.test(document.activeElement.tagName))) { renderHeader(); refresh(); }
  });

  /* ---------- start ---------- */
  setTab(renderers[ui.tab] ? ui.tab : 'log');
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
})();

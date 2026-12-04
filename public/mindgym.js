/* Mind Gym: a self-contained training module. It stores everything under S.mind (additive),
   never touches the legacy XP formula, and syncs through the existing progress document. */
(function attachMindGym(root) {
  'use strict';
  const INTERVALS = [1, 3, 7, 14, 30];          // spaced-review gaps in days, by box
  const XP = { read: 15, recall: 5, review: 2, written: 10, tick: 4, field: 40, chapter: 20, test: 30 };
  const TEST_SIZE = 8, TEST_PASS = 0.7, TEST_LOCK_MS = 0;   // quizzes may be retried immediately
  const LINK_KEY = 'sys90_mindlib';              // device-local book link (PDFs never sync)
  const KEY_KEY = 'sys90_mindkey', MODEL_KEY = 'sys90_mindmodel';   // device-local only, never synced
  const MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
  const MIN_WRITTEN = 40, MIN_FIELD = 60;

  let api = null, DATA = null, loadError = '';
  const UI = { screen: 'home', book: '', n: 1, step: null, idx: 0, picked: null, ok: false, shown: false, ticks: [], fill: '', review: null, test: null, grade: { busy: false, error: '', feedback: '', matched: null }, keyInput: '', modelInput: '' };
  let grader = { busy: false, error: '', note: '' };
  const DRAFT_KEY = 'sys90_mindrafts';
  const readDrafts = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}'); } catch (e) { return {}; } };
  const dk = k => `${UI.book}:${UI.n}:${k}`;
  const getDraft = k => readDrafts()[dk(k)] || '';
  const setDraft = (k, v) => { const o = readDrafts(); if (v) o[dk(k)] = v; else delete o[dk(k)]; try { localStorage.setItem(DRAFT_KEY, JSON.stringify(o)); } catch (e) { /* ignore */ } };

  const esc = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); };
  const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

  function mind() {
    const S = api.state();
    if (!S.mind || typeof S.mind !== 'object') S.mind = { v: 1 };
    const m = S.mind;
    m.ledger = m.ledger || {}; m.ch = m.ch || {}; m.sr = m.sr || {}; m.tests = m.tests || {};
    m.shelf = m.shelf || {}; m.shelf.active = Array.isArray(m.shelf.active) ? m.shelf.active.slice(0,3) : []; m.shelf.waiting = Array.isArray(m.shelf.waiting) ? m.shelf.waiting : []; m.shelf.reread = Array.isArray(m.shelf.reread) ? m.shelf.reread : [];
    m.chapterLines = m.chapterLines || {};
    return m;
  }
  function markAnswerToday() {
    const m = mind(), today = dayKey();
    m.daily = m.daily || {};
    const row = m.daily[today] = m.daily[today] || { answers: 0 };
    row.answerIds = row.answerIds || {};
    for (let i = 0; i < (Number(row.answers) || 0); i++) row.answerIds[`legacy:${i}`] = true;
    row.answerIds[`${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`] = true;
    row.answers = Object.keys(row.answerIds).length;
    m.updatedAt = Date.now();
  }
  const touch = () => { mind().updatedAt = Date.now(); api.save(); };
  const bookOf = id => (DATA?.books || []).find(b => b.id === id);
  const chapterOf = (bid, n) => bookOf(bid)?.chapters.find(c => c.n === n);
  const cs = (bid, n) => { const m = mind(); return m.ch[`${bid}:${n}`] = m.ch[`${bid}:${n}`] || {}; };

  function shelfState() {
    const m = mind();
    m.shelf = m.shelf || {};
    m.shelf.activeIds = Array.isArray(m.shelf.activeIds) ? m.shelf.activeIds.slice(0, 3) : (Array.isArray(m.shelf.active) ? m.shelf.active.slice(0, 3) : []);
    m.shelf.waitingIds = Array.isArray(m.shelf.waitingIds) ? m.shelf.waitingIds : (Array.isArray(m.shelf.waiting) ? m.shelf.waiting : []);
    m.shelf.rereadIds = Array.isArray(m.shelf.rereadIds) ? m.shelf.rereadIds : (Array.isArray(m.shelf.reread) ? m.shelf.reread : []);
    m.shelf.rereadingId = typeof m.shelf.rereadingId === 'string' ? m.shelf.rereadingId : '';
    m.chapterLines = m.chapterLines || {};
    return m.shelf;
  }

  function refreshShelf() {
    const m = mind(), shelf = shelfState(), ids = (DATA?.books || []).map(b => b.id);
    const valid = new Set(ids);
    shelf.activeIds = shelf.activeIds.filter(id => valid.has(id)).slice(0, 3);
    shelf.waitingIds = shelf.waitingIds.filter(id => valid.has(id));
    shelf.rereadIds = shelf.rereadIds.filter(id => valid.has(id));
    if (!shelf.activeIds.length && !shelf.waitingIds.length && !shelf.rereadIds.length) {
      shelf.activeIds = ids.slice(0, 3);
      shelf.waitingIds = ids.slice(3);
    }
    for (const bid of [...shelf.activeIds]) {
      const b = bookOf(bid);
      if (b && b.chapters.every(c => !!cs(bid, c.n).done) && !shelf.rereadIds.includes(bid)) {
        shelf.activeIds = shelf.activeIds.filter(id => id !== bid);
        shelf.rereadIds.push(bid);
      }
    }
    while (shelf.activeIds.length < 3 && shelf.waitingIds.length) shelf.activeIds.push(shelf.waitingIds.shift());
    shelf.rereadIds = [...new Set(shelf.rereadIds)];
    m.updatedAt = Date.now();
  }

  function startReread(bid) {
    const shelf = shelfState();
    if (!shelf.rereadIds.includes(bid)) return false;
    shelf.rereadingId = bid;
    touch();
    return true;
  }

  function saveReflection(bookId, chapter, line) {
    const text = String(line || '').trim();
    if (!text) return false;
    const m = mind(), key = `${bookId}:${Number(chapter) || 0}`;
    m.chapterLines[key] = m.chapterLines[key] || [];
    m.chapterLines[key].push({ text, at: Date.now() });
    m.updatedAt = Date.now();
    if (api.markReflectionDone) api.markReflectionDone(bookId, chapter, text);
    touch();
    return true;
  }

  /* ---------- XP: a ledger keyed by id, so nothing can be awarded twice ---------- */
  function award(id, xp, muscle, why) {
    const m = mind();
    if (m.ledger[id]) return 0;
    m.ledger[id] = { xp, m: muscle, at: Date.now(), why };
    return xp;
  }
  const totalXp = (muscle) => Object.values(mind().ledger).reduce((a, e) => a + (!muscle || e.m === muscle ? Number(e.xp) || 0 : 0), 0);
  const levelOf = (xp, k) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / k));
  const barOf = (xp, k) => { const L = levelOf(xp, k), a = k * (L - 1) ** 2, b = k * L * L; return { L, pct: Math.round((xp - a) / (b - a) * 100), next: b - xp }; };
  const todayXp = () => { const t = dayKey(); return Object.values(mind().ledger).filter(e => dayKey(new Date(e.at)) === t).reduce((a, e) => a + (Number(e.xp) || 0), 0); };
  const streak = () => {
    const days = new Set(Object.values(mind().ledger).map(e => dayKey(new Date(e.at))));
    let d = dayKey(), n = 0;
    if (!days.has(d)) d = addDays(d, -1);
    while (days.has(d)) { n++; d = addDays(d, -1); }
    return n;
  };

  /* ---------- reading: pages tracked by the Library reader ---------- */
  function linkedLib(bid) {
    const S = api.state();
    let id = null;
    try { id = (JSON.parse(localStorage.getItem(LINK_KEY) || '{}'))[bid]; } catch (e) { /* ignore */ }
    if (id && S.lib?.[id]) return id;
    const re = new RegExp(bookOf(bid)?.match || bid, 'i');
    id = Object.keys(S.lib || {}).find(k => re.test(S.lib[k].t || '')) || null;
    if (id) setLink(bid, id);
    return id;
  }
  function setLink(bid, id) {
    let o = {}; try { o = JSON.parse(localStorage.getItem(LINK_KEY) || '{}'); } catch (e) { /* ignore */ }
    o[bid] = id; try { localStorage.setItem(LINK_KEY, JSON.stringify(o)); } catch (e) { /* ignore */ }
  }
  function pagesRead(bid, ch) {
    const id = linkedLib(bid), S = api.state();
    if (!id) return 0;
    const seen = new Set();
    for (const day of Object.values(S.rd || {})) for (const p of (day[id] || [])) if (p >= ch.pages[0] && p <= ch.pages[1]) seen.add(p);
    return seen.size;
  }
  const pageCount = ch => ch.pages[1] - ch.pages[0] + 1;
  const readEnough = (bid, ch) => { const st = cs(bid, ch.n); return !!st.readAt || pagesRead(bid, ch) >= Math.ceil(pageCount(ch) * 0.5); };

  /* ---------- spaced review ---------- */
  function schedule(id, correctFirst) {
    const sr = mind().sr, cur = sr[id] || { box: 0 };
    const box = correctFirst ? Math.min(cur.box + 1, INTERVALS.length - 1) : 0;
    sr[id] = { box, due: addDays(dayKey(), INTERVALS[box]), at: Date.now() };
  }
  function dueItems(limit = 5) {
    const t = dayKey(), out = [];
    for (const b of DATA?.books || []) for (const c of b.chapters) {
      if (!cs(b.id, c.n).recallDone) continue;
      c.recall.forEach((it, i) => {
        const id = `${b.id}:${c.n}:r${i}`, s = mind().sr[id];
        if (s && s.due <= t) out.push({ id, b, c, it, i, due: s.due });
      });
    }
    return out.sort((a, b) => a.due.localeCompare(b.due)).slice(0, limit);
  }

  /* ---------- answer checking ---------- */
  function isRight(it, value) {
    if (it.t === 'mcq') return Number(value) === it.a;
    if (it.t === 'list') {
      const lines = norm(value).split(/[\n,;]+/).map(norm).filter(Boolean);
      const answers = (it.items || []).map(norm);
      const matched = answers.filter(answer => lines.some(line => line.includes(answer) || answer.includes(line))).length;
      return matched >= Math.max(1, Number(it.minCorrect) || 1);
    }
    const v = ` ${norm(value)} `;
    return it.a.some(a => v.includes(` ${norm(a)} `));
  }
  const answerText = it => it.t === 'mcq'
    ? it.o[it.a]
    : it.t === 'list'
      ? (it.items || []).join(', ')
      : (it.a || [])[0] || '';

  /* ---------- actions ---------- */
  function answerRecall(bid, ch, i, value) {
    const it = ch.recall[i], st = cs(bid, ch.n), id = `${bid}:${ch.n}:r${i}`;
    st.rc = st.rc || {};
    const prev = st.rc[i] || { tries: 0 };
    const ok = isRight(it, value);
    prev.tries += 1;
    if (ok) {
      prev.ok = true;
      if (prev.tries === 1) award(`q:${id}`, XP.recall, it.muscle || bookOf(bid).muscle, 'recall');
      schedule(id, prev.tries === 1);
    } else if (prev.tries === 1) schedule(id, false);
    st.rc[i] = prev;
    if (ch.recall.every((_, k) => st.rc[k]?.ok) && !st.recallDone) { st.recallDone = Date.now(); award(`rc:${bid}:${ch.n}`, XP.read, bookOf(bid).muscle, 'recall set'); }
    st.updatedAt = Date.now(); touch();
    markAnswerToday();
    touch();
    return ok;
  }

  function submitWritten(bid, ch, kind, ticks, extra = {}) {
    const q = ch[kind], st = cs(bid, ch.n), need = Math.ceil(q.pts.length * 0.6), got = ticks.filter(Boolean).length;
    const pass = got >= need;
    st[kind] = Object.assign(st[kind] || {}, { text: getDraft(kind) || st[kind]?.text || '', ticks, pass, at: Date.now() }, extra);
    if (pass) award(`w:${bid}:${ch.n}:${kind}`, XP.written + XP.tick * got, q.muscle || ch.muscle || bookOf(bid).muscle, kind);
    st.updatedAt = Date.now(); touch();
    return pass;
  }

  function submitField(bid, ch, text) {
    const st = cs(bid, ch.n);
    st.fl = { text, at: Date.now() };
    st.done = Date.now();
    const muscle = ch.muscle || bookOf(bid).muscle;
    award(`f:${bid}:${ch.n}`, XP.field, muscle, 'field test');
    award(`ch:${bid}:${ch.n}`, XP.chapter, muscle, 'chapter complete');
    if (api.recordMindEvent) {
      api.recordMindEvent({ id:`mind-field:${bid}:${ch.n}`, kind:'fieldTest', bookId:bid, chapter:ch.n, at:new Date(st.done).toISOString() });
      api.recordMindEvent({ id:`mind-chapter:${bid}:${ch.n}`, kind:'chapterCleared', bookId:bid, chapter:ch.n, at:new Date(st.done).toISOString() });
      const b = bookOf(bid);
      if (b?.chapters?.every(c => cs(bid, c.n).done)) {
        api.recordMindEvent({ id:`mind-book:${bid}`, kind:'bookFinished', bookId:bid, chapter:b.chapters.length, at:new Date(st.done).toISOString() });
      }
    }
    st.updatedAt = Date.now(); touch();
  }

  /* ---------- AI grader: browser-direct Gemini call with a device-local key ---------- */
  const readLocal = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const writeLocal = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* ignore */ } };
  const graderKey = () => readLocal(KEY_KEY);
  const graderModel = () => readLocal(MODEL_KEY);

  async function pickModel(key) {
    const r = await fetch(`${MODELS_URL}?key=${encodeURIComponent(key)}&pageSize=200`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || `The key was rejected (${r.status})`);
    const usable = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent'));
    const rank = m => {
      const name = String(m.name || '').replace(/^models\//, '');
      if (/lite|image|tts|audio|live|embedding/.test(name)) return 3;
      if (/flash/.test(name)) return 0;
      return /pro/.test(name) ? 1 : 2;
    };
    usable.sort((a, b) => rank(a) - rank(b));
    if (!usable.length) throw new Error('That key has no Gemini text model available');
    return String(usable[0].name).replace(/^models\//, '');
  }

  async function connectKey(rawKey, rawModel) {
    const key = String(rawKey || '').trim();
    grader = { busy: true, error: '', note: 'Checking the key…' };
    try {
      if (!key) throw new Error('Paste the key first');
      const model = String(rawModel || '').trim() || await pickModel(key);
      writeLocal(KEY_KEY, key); writeLocal(MODEL_KEY, model);
      grader = { busy: false, error: '', note: `Connected · ${model}` };
    } catch (e) {
      writeLocal(KEY_KEY, ''); writeLocal(MODEL_KEY, '');
      grader = { busy: false, error: String(e?.message || e || 'Could not connect'), note: '' };
    }
    return grader;
  }

  function parseGrade(raw, count) {
    let obj = null;
    const text = String(raw || '').trim();
    try { obj = JSON.parse(text); } catch (e) { /* fall through */ }
    if (!obj) { const m = text.match(/\{[\s\S]*\}/); if (m) { try { obj = JSON.parse(m[0]); } catch (e2) { /* ignore */ } } }
    const matched = Array.isArray(obj?.matched)
      ? [...new Set(obj.matched.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n < count))].sort((a, b) => a - b)
      : [];
    return { matched, feedback: String(obj?.feedback || '').slice(0, 300) };
  }

  async function gradeAnswer(kind, q, text) {
    const key = graderKey(), model = graderModel();
    if (!key || !model) throw new Error('Add your Gemini key in the AI grader panel first');
    const prompt = [
      'You are grading a student’s short written answer, written from memory.',
      `Question: ${q.q}`,
      'Key points a complete answer would make:',
      ...q.pts.map((p, i) => `${i}. ${p}`),
      'Student answer:', '"""', text, '"""',
      'Return the 0-based indices of the key points the answer genuinely made. A paraphrase counts; naming a topic without the actual point does not. Do not credit points that are only implied.',
    ].join('\n');
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: { matched: { type: 'ARRAY', items: { type: 'INTEGER' } }, feedback: { type: 'STRING' } },
          required: ['matched', 'feedback'],
        },
      },
    };
    const r = await fetch(`${MODELS_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || `The grader failed (${r.status})`);
    const raw = j?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    return parseGrade(raw, q.pts.length);
  }

  function graderPanel() {
    const key = graderKey(), model = graderModel();
    let o = `<div class="pn"><h2>AI grader</h2><div class="sub" style="margin-bottom:8px">Paste a Google AI Studio (Gemini) key to grade written answers. It stays on this device only — it is never synced, exported or included in a backup. Restrict the key to this site in Google AI Studio.</div>`;
    if (key) {
      o += `<div class="sub" style="margin-bottom:6px">Connected · ${esc(model || 'model not set')} · key …${esc(key.slice(-4))}</div><div class="row"><button class="b" data-mg="gradeoff">Remove key</button></div>`;
    } else {
      o += `<input data-mg-in="key" id="mgkey" autocomplete="off" spellcheck="false" placeholder="Paste API key" value="${esc(UI.keyInput)}"><input data-mg-in="model" id="mgmodel" autocomplete="off" spellcheck="false" placeholder="Model (leave blank to detect)" value="${esc(UI.modelInput || model)}"><div class="row" style="margin-top:8px"><button class="b" data-mg="gradeon">${grader.busy ? 'Checking…' : 'Save key'}</button></div>`;
    }
    if (grader.error) o += `<div class="pn bn">${esc(grader.error)}</div>`;
    else if (grader.note) o += `<div class="sub">${esc(grader.note)}</div>`;
    return o + '</div>';
  }

  function stepState(bid, ch) {
    const st = cs(bid, ch.n);
    const steps = [
      { k: 'read', t: 'Read', done: readEnough(bid, ch) },
      { k: 'recall', t: 'Recall', done: !!st.recallDone },
      { k: 'explain', t: 'Explain', done: !!st.explain?.pass },
    ];
    if (ch.claim) steps.push({ k: 'claim', t: 'Claim check', done: !!st.claim?.pass });
    steps.push({ k: 'spot', t: 'Spot it', done: !!st.spot?.pass });
    steps.push({ k: 'decide', t: 'Decide', done: !!st.decide?.pass });
    let open = true;
    steps.forEach(s => { s.open = open; if (!s.done) open = false; });
    return steps;
  }
  const stepOpen = (bid, ch, k) => !!stepState(bid, ch).find(x => x.k === k)?.open;
  const nextChapter = bid => (bookOf(bid)?.chapters || []).find(c => !cs(bid, c.n).done) || null;

  /* ---------- level tests: one per earned Mind level, fresh questions each attempt ---------- */
  const tests = () => mind().tests;
  function testPool() {
    const out = [];
    const rereadingId = shelfState().rereadingId;
    for (const b of DATA?.books || []) {
      if (rereadingId && b.id !== rereadingId) continue;
      for (const c of b.chapters) {
        if (!cs(b.id, c.n).done) continue;
        c.recall.forEach((it, i) => out.push({ id: `${b.id}:${c.n}:r${i}`, b, c, chapter: c.title, it }));
      }
    }
    return out;
  }
  const seeded = seed => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  function pickItems(level, attempt, size = TEST_SIZE) {
    const a = testPool(), rnd = seeded((level * 7919 + attempt * 104729) >>> 0);
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a.slice(0, Math.min(size, a.length));
  }
  function nextTestLevel() {
    const earned = levelOf(totalXp(), 50);
    for (let L = 2; L <= earned; L++) if (!tests()[L]?.passedAt) return L;
    return null;
  }
  function testInfo(level) {
    const t = tests()[level] || {}, passed = !!t.passedAt, lockUntil = Number(t.lockUntil) || 0;
    const locked = !passed && lockUntil > Date.now(), pool = testPool().length;
    const unlocked = levelOf(totalXp(), 50) >= Number(level);
    return { level: Number(level), unlocked, passed, passedAt: passed ? t.passedAt : null, locked, lockUntil, left: locked ? lockUntil - Date.now() : 0, best: Number(t.best) || 0, attempt: Number(t.attempt) || 0, pool, size: Math.min(TEST_SIZE, pool), need: Math.ceil(Math.min(TEST_SIZE, pool) * TEST_PASS), ready: unlocked && !passed && !locked && pool > 0 };
  }
  function startTest(level) {
    if (!testInfo(level).ready) return false;
    const t = tests()[level] = tests()[level] || {};
    t.attempt = (Number(t.attempt) || 0) + 1;
    const reread = !!shelfState().rereadingId;
    const size = reread ? Math.min(10, testPool().length) : TEST_SIZE;
    UI.test = { level: Number(level), items: pickItems(level, t.attempt, size), i: 0, right: 0, shown: false, picked: null, ok: false, done: null, reread };
    UI.screen = 'test'; UI.fill = ''; touch();
    return true;
  }
  function answerTest(value) {
    const T = UI.test; if (!T || T.done || T.shown) return;
    const it = T.items[T.i].it, ok = isRight(it, value);
    T.ok = ok; T.picked = it.t === 'mcq' ? Number(value) : null; T.shown = true;
    if (ok) T.right += 1;
    markAnswerToday();
  }
  function finishTest() {
    const T = UI.test, t = tests()[T.level] = tests()[T.level] || {};
    const need = Math.max(1, Math.ceil(T.items.length * (T.reread ? 0.8 : TEST_PASS))), pass = T.right >= need;
    t.best = Math.max(Number(t.best) || 0, T.right);
    t.at = Date.now();
    if (pass) {
      t.passedAt = Date.now(); t.lockUntil = 0;
      award(`lt:${T.level}`, XP.test, 'critical', `level ${T.level} test`);
      const first = T.items[0] || null;
      if (api.markQuizPassed) api.markQuizPassed({ reflectionPending: true, bookId: first?.b?.id || '', chapter: first?.c?.n || 0 });
      api.toast(`Level ${T.level} test passed`);
    } else {
      t.lockUntil = 0;
      api.toast(`Not passed: ${T.right} of ${T.items.length}. Try again now.`);
    }
    T.done = { pass, right: T.right, total: T.items.length, need, bookId: pass ? (T.items[0]?.b?.id || '') : '', chapter: pass ? (T.items[0]?.c?.n || 0) : 0 };
    touch();
  }
  function advanceTest() {
    const T = UI.test; if (!T || T.done) return;
    T.i += 1; T.shown = false; T.picked = null; T.ok = false; UI.fill = '';
    if (T.i >= T.items.length) finishTest();
  }

  /* ---------- views ---------- */
  const bar = pct => `<div class="bar" style="margin:8px 0"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;

  function homeView() {
    refreshShelf();
    const key = dayKey(), training = (mind().training ||= {})[key] || {};
    const readingDone = !!training.readingDone, quizDone = !!training.quizPassed;
    const shelf = shelfState();
    let o = `<div class="pn"><div class="mg-k">MIND GYM</div><h1>Today's training</h1></div>`;
    o += `<div class="pn"><h2>1. Read · 30 minutes</h2><div class="sub">${readingDone ? 'Reading complete.' : 'Read from your bookshelf for 30 minutes.'}</div>${readingDone ? '' : `<button class="b" data-mg="reading-start">Start 30 minutes</button><button class="b" data-mg="reading-finish" style="margin-left:8px">Finish</button>`}</div>`;
    o += `<div class="pn"><h2>2. Chapter quiz</h2><div class="sub">${quizDone ? 'Quiz complete.' : 'A mix of written and multiple-choice questions.'}</div>${quizDone ? '' : `<button class="b" data-mg="quiz-start">Start quiz</button>`}</div>`;

    const activeBio = shelf.activeIds.some(id => bookOf(id)?.kind === 'biography');
    o += `<div class="pn"><div class="row sp"><h2>Bookshelf</h2><span class="sub">${shelf.activeIds.length} of 3 active</span></div>`;
    o += `<h3>Active</h3>`;
    if (!activeBio) o += `<div class="sub" style="margin:8px 0;border:1px solid var(--ln);padding:10px">Add a biography</div>`;
    for (const id of shelf.activeIds) {
      const b = bookOf(id); if (!b) continue;
      const finished = bookFinished(id);
      o += `<div class="row sp" style="margin:8px 0"><div><strong>${esc(b.title)}</strong><div class="sub">${esc(b.kind || 'idea')} · ${finished ? 'finished' : 'active'}</div></div><button class="b" data-mg="book" data-b="${esc(id)}">Open</button></div>`;
    }
    if (shelf.waitingIds.length) {
      o += `<h3>Waiting</h3>`;
      for (const id of shelf.waitingIds) {
        const b = bookOf(id); if (!b) continue;
        o += `<div class="row sp" style="margin:8px 0"><div><strong>${esc(b.title)}</strong><div class="sub">Waiting for an active slot</div></div><button class="b" data-mg="book" data-b="${esc(id)}">Open</button></div>`;
      }
    }
    if (shelf.rereadIds.length) {
      o += `<h3>Reread</h3>`;
      for (const id of shelf.rereadIds) {
        const b = bookOf(id); if (!b) continue;
        o += `<div class="row sp" style="margin:8px 0"><div><strong>${esc(b.title)}</strong><div class="sub">Finished · can reread anytime</div></div><button class="b" data-mg="reread" data-b="${esc(id)}">Reread</button></div>`;
      }
    }
    o += `<div class="row" style="margin-top:10px"><button class="b" data-at="new">Add PDF</button></div></div>`;
    o += `<div class="pn"><button class="b" data-mg="signin">Sign in with Google</button><div class="sub" style="margin-top:6px">Progress saves quietly in the background.</div></div>`;
    return o;
  }

  function bookView() {
    refreshShelf();
    const b = bookOf(UI.book);
    if (!b) return homeView();
    const refs = [];
    for (const [key, rows] of Object.entries(mind().chapterLines || {})) {
      if (key.startsWith(`${b.id}:`) && Array.isArray(rows)) {
        const chapter = Number(key.split(':')[1]) || 0;
        rows.forEach(row => refs.push({ chapter, text: row.text }));
      }
    }
    let o = `<div class="pn"><div class="row sp"><h1>${esc(b.title)}</h1><button class="b" data-mg="home">Back</button></div><div class="sub">${esc(b.kind || 'idea')} · ${bookFinished(b.id) ? 'Finished' : 'In progress'}</div></div>`;
    o += `<div class="pn"><h2>What I will do differently</h2>`;
    o += refs.length ? refs.map(r => `<div style="margin:8px 0"><div class="sub">Chapter ${r.chapter}</div><div>${esc(r.text)}</div></div>`).join('') : '<div class="sub">No lines yet.</div>';
    o += `</div>`;
    return o;
  }

  const muscleName = id => (DATA?.muscles || []).find(m => m.id === id)?.name || id;

  function chaptersView() {
    const b = bookOf(UI.book);
    let o = `<div class="pn"><div class="row sp"><h1>${esc(b.title)}</h1><button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="home">Back</button></div></div>`;
    let unlocked = true;
    for (const c of b.chapters) {
      const st = cs(b.id, c.n), done = !!st.done, open = unlocked;
      if (!done) unlocked = false;
      o += `<button class="t ${done ? 'd' : ''}" ${open ? `data-mg="chapter" data-b="${esc(b.id)}" data-n="${c.n}"` : 'disabled'}><span class="bx">${done ? '✓' : ''}</span><span class="tt">${c.n}. ${esc(c.title)}<br><span class="tg">Pages ${c.pages[0]}–${c.pages[1]}${open || done ? '' : ' · locked'}</span></span></button>`;
    }
    return o;
  }

  function libraryBlock(b, ch) {
    const id = linkedLib(b.id), S = api.state();
    if (id) {
      const have = api.have(id);
      return have
        ? `<div class="row"><button class="b" data-mg="open" data-b="${esc(b.id)}" data-p="${ch.pages[0]}">Open pages ${ch.pages[0]}–${ch.pages[1]}</button></div>`
        : `<div class="sub" style="margin-bottom:8px">The file is not on this phone yet.</div><button class="b" data-at="${esc(id)}">Add file</button>`;
    }
    const ids = Object.keys(S.lib || {});
    return `<div class="sub" style="margin-bottom:8px">Add the PDF to your Library once. It stays on this phone.</div><div class="row"><button class="b" data-at="new">Add PDF</button>${ids.length ? `<button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="pick" data-b="${esc(b.id)}">Use a book I already added</button>` : ''}</div>`;
  }

  function chapterView() {
    const b = bookOf(UI.book), ch = chapterOf(UI.book, UI.n), steps = stepState(b.id, ch), st = cs(b.id, ch.n);
    const cur = UI.step && steps.find(s => s.k === UI.step && s.open) ? UI.step : (steps.find(s => !s.done) || steps[steps.length - 1]).k;
    UI.step = cur;
    let o = `<div class="pn"><div class="row sp"><h1>${ch.n}. ${esc(ch.title)}</h1><button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="chapters" data-b="${esc(b.id)}">Back</button></div><div class="sub">${esc(b.title)} · ${esc(muscleName(b.muscle))}</div>
      <div class="mg-steps">${steps.map(s => `<button class="mg-step ${s.done ? 'd' : ''} ${s.k === cur ? 'on' : ''}" ${s.open ? `data-mg="step" data-s="${s.k}"` : 'disabled'}>${s.done ? '✓ ' : ''}${esc(s.t)}</button>`).join('')}</div></div>`;
    if (ch.caution) o = o.replace('</div><div class="pn">', `</div><div class="pn bn">${esc(ch.caution)}</div><div class="pn">`);
    o += `<div class="pn">${stepBody(b, ch, cur, st)}</div>`;
    return o;
  }

  function stepBody(b, ch, k, st) {
    if (k === 'read') {
      const n = pagesRead(b.id, ch), total = pageCount(ch), ok = readEnough(b.id, ch);
      return `<h2>Read</h2><div class="sub" style="margin-bottom:8px">Pages ${ch.pages[0]}–${ch.pages[1]}. The reader counts a page after a few seconds on it.</div>${libraryBlock(b, ch)}<div class="sub" style="margin:10px 0 4px">${n} of ${total} pages read${ok ? ' · unlocked' : ' · read half to unlock the questions'}</div>${bar(n / total * 100)}${ok ? '' : `<button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="readelsewhere">I read this somewhere else</button>`}${ok ? `<div class="row" style="margin-top:8px"><button class="b" data-mg="step" data-s="recall">Go to recall</button></div>` : ''}`;
    }
    if (k === 'recall') return recallBody(b, ch, st);
    if (k === 'field') return fieldBody(b, ch, st);
    return writtenBody(b, ch, k, st);
  }

  const firstOpen = (st, ch) => { const i = ch.recall.findIndex((_, k) => !st.rc?.[k]?.ok); return i < 0 ? 0 : i; };

  function recallBody(b, ch, st) {
    st.rc = st.rc || {};
    const allOk = ch.recall.every((_, k) => st.rc[k]?.ok);
    if (allOk && !UI.shown) return `<h2>Recall · done</h2><div class="sub">All ${ch.recall.length} answered. These come back as spaced review.</div><div class="row" style="margin-top:8px"><button class="b" data-mg="step" data-s="explain">Continue</button></div>`;
    const i = Math.min(UI.idx, ch.recall.length - 1), it = ch.recall[i];
    let o = `<h2>Recall ${i + 1} of ${ch.recall.length}</h2><div style="margin:6px 0 10px">${esc(it.q)}</div>`;
    if (it.t === 'mcq') {
      o += it.o.map((t, j) => {
        let cls = '';
        if (UI.shown) cls = j === it.a ? 'd' : (j === UI.picked ? 'pen' : '');
        return `<button class="t ${cls}" ${UI.shown ? 'disabled' : `data-mg="answer" data-v="${j}"`}><span class="tt">${esc(t)}</span></button>`;
      }).join('');
    } else {
      o += `<input data-mg-in="fill" id="mgfill" autocomplete="off" placeholder="Your answer" value="${esc(UI.fill)}" ${UI.shown ? 'disabled' : ''}>${UI.shown ? '' : `<div class="row" style="margin-top:8px"><button class="b" data-mg="answer" data-fill="1">Check</button></div>`}`;
    }
    if (UI.shown) {
      o += `<div class="pn bn ${UI.ok ? 'ok' : ''}" style="margin-top:10px">${UI.ok ? 'Correct.' : 'Not quite. The answer is: ' + esc(answerText(it))}${it.why ? `<div class="sub" style="margin-top:4px">${esc(it.why)}</div>` : ''}</div><div class="row"><button class="b" data-mg="next">${UI.ok ? (allOk ? 'Finish' : 'Next') : 'Try again'}</button></div>`;
    }
    return o;
  }

  function writtenBody(b, ch, k, st) {
    const q = ch[k], rec = st[k] || {}, label = { explain: 'Explain', claim: 'Claim check', spot: 'Spot it', decide: 'Decide' }[k];
    const draft = getDraft(k) || rec.text || '';
    if (rec.pass && !UI.shown) {
      const nx = { explain: ch.claim ? 'claim' : 'spot', claim: 'spot', spot: 'decide', decide: 'field' }[k];
      return `<h2>${label} · done</h2><div class="sub" style="white-space:pre-wrap;margin:6px 0">${esc(rec.text || '')}</div>${rec.feedback ? `<div class="pn bn ok"><div class="sub">Grader: ${esc(rec.feedback)}</div></div>` : ''}<div class="row"><button class="b" data-mg="step" data-s="${nx}">Continue</button></div>`;
    }
    let o = `<h2>${label}</h2><div style="margin:6px 0 10px">${esc(q.q)}</div><textarea class="mg-ta" data-mg-in="${k}" rows="6" placeholder="Write from memory, in your own words." ${UI.shown ? 'disabled' : ''}>${esc(draft)}</textarea>`;
    if (!UI.shown) {
      const len = draft.trim().length, ready = !!graderKey() && !!graderModel(), off = len < MIN_WRITTEN || UI.grade.busy;
      o += `<div class="sub" id="mgcount" style="margin:6px 0">${len} / ${MIN_WRITTEN} characters minimum</div>`;
      o += ready
        ? `<div class="row"><button class="b" data-mg="grade" data-k="${k}" ${off ? 'disabled' : ''}>${UI.grade.busy ? 'Grading…' : 'Grade with AI'}</button><button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="reveal" ${off ? 'disabled' : ''}>Check it myself</button></div>`
        : `<button class="b" data-mg="reveal" ${off ? 'disabled' : ''}>Show key points</button><div class="sub" style="margin-top:6px">Add a Gemini key on the Mind home screen to have this graded for you.</div>`;
      if (UI.grade.error) o += `<div class="pn bn">${esc(UI.grade.error)}</div>`;
      else if (UI.grade.feedback) o += `<div class="pn bn"><div class="sub">Grader: ${esc(UI.grade.feedback)}</div></div>`;
    } else {
      const need = Math.ceil(q.pts.length * 0.6);
      o += `<div class="sub" style="margin:10px 0 6px">Tick only the points your answer really made. Be honest: this is your own training.</div>`;
      o += q.pts.map((p, i) => `<button class="t ${UI.ticks[i] ? 'd' : ''}" data-mg="tick" data-i="${i}"><span class="bx">${UI.ticks[i] ? '✓' : ''}</span><span class="tt">${esc(p)}</span></button>`).join('');
      o += `<div class="sub" style="margin:6px 0">Pass mark: ${need} of ${q.pts.length}</div><div class="row"><button class="b" data-mg="submit" data-k="${k}">Submit</button><button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="rewrite">Rewrite</button></div>`;
    }
    return o;
  }

  function fieldBody(b, ch, st) {
    if (st.done) return `<h2>Field Test · done</h2><div class="sub" style="white-space:pre-wrap;margin:6px 0">${esc(st.fl?.text || '')}</div><div class="pn bn ok">Chapter complete.</div><div class="row"><button class="b" data-mg="chapters" data-b="${esc(b.id)}">Back to chapters</button></div>`;
    const draft = getDraft('field'), len = draft.trim().length;
    return `<h2>Field Test · required</h2><div style="margin:6px 0 10px">${esc(ch.field)}</div><div class="sub" style="margin-bottom:6px">Log in 3 lines: what you did, what you noticed, what happened.</div><textarea class="mg-ta" data-mg-in="field" rows="5" placeholder="1. What I did&#10;2. What I noticed&#10;3. What happened">${esc(draft)}</textarea><div class="sub" id="mgcount" style="margin:6px 0">${len} / ${MIN_FIELD} characters minimum</div><button class="b" data-mg="finish" ${len >= MIN_FIELD ? '' : 'disabled'}>Log Field Test and complete chapter</button>`;
  }

  function reviewView() {
    const q = UI.review || (UI.review = { items: dueItems(5), i: 0, right: 0, shown: false, picked: null });
    let o = `<div class="pn"><div class="row sp"><h1>Review</h1><button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="home">Back</button></div></div>`;
    if (!q.items.length || q.i >= q.items.length) {
      UI.review = null;
      return o + `<div class="pn"><h2>Review done</h2><div class="sub">${q.items.length ? `${q.right} of ${q.items.length} right. Missed ones return tomorrow.` : 'Nothing is due right now.'}</div><div class="row" style="margin-top:10px"><button class="b" data-mg="home">Done</button></div></div>`;
    }
    const x = q.items[q.i];
    o += `<div class="pn"><h2>${q.i + 1} of ${q.items.length} · ${esc(x.c.title)}</h2><div style="margin:6px 0 10px">${esc(x.it.q)}</div>`;
    if (x.it.t === 'mcq') o += x.it.o.map((t, j) => `<button class="t ${q.shown ? (j === x.it.a ? 'd' : (j === q.picked ? 'pen' : '')) : ''}" ${q.shown ? 'disabled' : `data-mg="rans" data-v="${j}"`}><span class="tt">${esc(t)}</span></button>`).join('');
    else o += `<input data-mg-in="fill" id="mgfill" autocomplete="off" placeholder="Your answer" value="${esc(UI.fill)}" ${q.shown ? 'disabled' : ''}>${q.shown ? '' : `<div class="row" style="margin-top:8px"><button class="b" data-mg="rans" data-fill="1">Check</button></div>`}`;
    if (q.shown) o += `<div class="pn bn ${q.ok ? 'ok' : ''}" style="margin-top:10px">${q.ok ? 'Correct.' : 'Not quite. The answer is: ' + esc(answerText(x.it))}</div><div class="row"><button class="b" data-mg="rnext">Next</button></div>`;
    return o + '</div>';
  }

  function levelTestPanel() {
    const lv = nextTestLevel(), all = tests();
    const passed = Object.keys(all).filter(k => all[k]?.passedAt).map(Number).sort((a, b) => a - b);
    let o = `<div class="pn"><h2>Level tests</h2><div class="sub" style="margin-bottom:8px">Mixed questions from chapters you finished. ${Math.ceil(TEST_SIZE * TEST_PASS)} right to pass, fresh questions on every retry.</div>`;
    if (passed.length) o += `<div class="sub" style="margin-bottom:8px">Verified: ${passed.map(n => 'Lv ' + n).join(' · ')}</div>`;
    if (!lv) return o + `<div class="sub">Every level you have earned is verified.</div></div>`;
    const info = testInfo(lv);
    if (info.locked) o += `<div class="pn bn">Locked · retry in ${Math.max(1, Math.ceil(info.left / 60000))} min</div>`;
    else if (!info.pool) o += `<div class="sub">Finish a chapter to unlock test questions.</div>`;
    else o += `<button class="t" data-mg="test" data-l="${lv}"><span class="bx"></span><span class="tt">Mind level ${lv} test<br><span class="tg">${info.size} questions · ${info.need} to pass · best ${info.best} of ${info.size}</span></span></button>`;
    return o + '</div>';
  }

  function testView() {
    const T = UI.test;
    if (!T) return homeView();
    let o = `<div class="pn"><div class="row sp"><h1>Mind level ${T.level} test</h1><button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="thome">Exit</button></div><div class="sub">${T.items.length} questions from chapters you finished. Answers are checked, not self-ticked.</div></div>`;
    if (T.done) {
      const d = T.done;
      o += `<div class="pn bn ${d.pass ? 'ok' : ''}"><h2>${d.pass ? 'Passed' : 'Not passed'}</h2><div class="sub">${d.right} of ${d.total} correct · needed ${d.need}</div>`;
      o += d.pass
        ? `<div class="pn"><h2>What will I do differently because of this?</h2><textarea id="mgreflection" class="mg-ta" rows="3" maxlength="280" placeholder="Write one line"></textarea><div class="row" style="margin-top:10px"><button class="b" data-mg="reflection-save" data-b="${esc(d.bookId)}" data-n="${d.chapter}">Save line</button></div></div>`
        : `<div class="sub" style="margin-top:8px">The retry uses different questions and is ready now.</div><div class="row" style="margin-top:10px"><button class="b" data-mg="test" data-l="${T.level}">Try again</button><button class="b" style="background:none;color:var(--dm);border:1px solid var(--ln)" data-mg="thome">Back</button></div>`;
      return o + '</div>';
    }
    const i = Math.min(T.i, T.items.length - 1), x = T.items[i], it = x.it;
    o += `<div class="pn"><h2>${i + 1} of ${T.items.length} · ${esc(x.chapter)}</h2><div style="margin:6px 0 10px">${esc(it.q)}</div>`;
    if (it.t === 'mcq') {
      o += it.o.map((t, j) => `<button class="t ${T.shown ? (j === it.a ? 'd' : (j === T.picked ? 'pen' : '')) : ''}" ${T.shown ? 'disabled' : `data-mg="tans" data-v="${j}"`}><span class="tt">${esc(t)}</span></button>`).join('');
    } else {
      o += `<input data-mg-in="tfill" id="mgfill" autocomplete="off" placeholder="Your answer" value="${esc(UI.fill)}" ${T.shown ? 'disabled' : ''}>${T.shown ? '' : `<div class="row" style="margin-top:8px"><button class="b" data-mg="tans" data-fill="1">Check</button></div>`}`;
    }
    if (T.shown) o += `<div class="pn bn ${T.ok ? 'ok' : ''}" style="margin-top:10px">${T.ok ? 'Correct.' : 'Not quite. The answer is: ' + esc(answerText(it))}</div><div class="row"><button class="b" data-mg="tnext">${i + 1 >= T.items.length ? 'See result' : 'Next'}</button></div>`;
    return o + '</div>';
  }

  function view() {
    if (UI.screen === 'book') return bookView();
    if (UI.screen === 'chapters') return chaptersView();
    if (UI.screen === 'chapter') return chapterView();
    if (UI.screen === 'review') return reviewView();
    if (UI.screen === 'test') return testView();
    return homeView();
  }

  /* ---------- events ---------- */
  const reset = () => { UI.step = null; UI.idx = 0; UI.picked = null; UI.ok = false; UI.shown = false; UI.ticks = []; UI.fill = ''; UI.grade = { busy: false, error: '', feedback: '', matched: null }; };

  function click(b) {
    const D = b.dataset, a = D.mg, bid = D.b || UI.book;
    if (!api) return;
    if (a === 'reading-start') { UI.readingStarted = Date.now(); api.render(); }
    else if (a === 'reading-finish') {
      if (!UI.readingStarted || Date.now() - UI.readingStarted < 30 * 60 * 1000) { api.toast('Read for 30 minutes before finishing'); return; }
      if (api.markReadingDone) api.markReadingDone();
    }
    else if (a === 'quiz-start') { if (!startTest(Math.max(1, levelOf(totalXp(), 50)))) api.toast('Finish a chapter to unlock quiz questions'); }
    else if (a === 'signin') { if (api.signIn) api.signIn(); }
    else if (a === 'book') { UI.screen = 'book'; UI.book = bid; }
    else if (a === 'reread') { if (startReread(bid)) { api.toast('Reread started'); UI.screen = 'home'; api.render(); } }
    else if (a === 'reflection-save') {
      const text = document.getElementById('mgreflection')?.value || '';
      if (!saveReflection(D.b, Number(D.n), text)) { api.toast('Write one line before continuing'); return; }
      api.toast('Line saved'); UI.screen = 'home'; api.render();
    }
    else if (a === 'home') { UI.screen = 'home'; UI.review = null; UI.test = null; }
    else if (a === 'chapters') { UI.screen = 'chapters'; UI.book = bid; UI.review = null; }
    else if (a === 'chapter') { UI.screen = 'chapter'; UI.book = bid; UI.n = Number(D.n); reset(); }
    else if (a === 'step') { const st = cs(UI.book, UI.n); UI.step = D.s; UI.idx = D.s === 'recall' ? firstOpen(st, chapterOf(UI.book, UI.n)) : 0; UI.picked = null; UI.ok = false; UI.shown = false; UI.ticks = []; UI.fill = ''; UI.grade = { busy: false, error: '', feedback: '', matched: null }; }
    else if (a === 'open') { const id = linkedLib(bid); if (id) { api.openAt(id, Number(D.p)); } return; }
    else if (a === 'pick') {
      const S = api.state(), ids = Object.keys(S.lib || {});
      const names = ids.map((id, i) => `${i + 1}. ${S.lib[id].t}`).join('\n');
      const v = prompt(`Which book is it?\n${names}`);
      const id = ids[Number(v) - 1];
      if (id) setLink(bid, id);
    }
    else if (a === 'readelsewhere') {
      if (!confirm('Mark this chapter as read outside the app? The questions only help if you really read it.')) return;
      cs(UI.book, UI.n).readAt = Date.now(); touch();
    }
    else if (a === 'answer') {
      if (UI.shown) return;
      const ch = chapterOf(UI.book, UI.n), it = ch.recall[Math.min(UI.idx, ch.recall.length - 1)];
      const val = D.fill ? (document.getElementById('mgfill')?.value || '') : D.v;
      if (D.fill && !norm(val)) return;
      UI.ok = answerRecall(UI.book, ch, UI.idx, val);
      UI.picked = it.t === 'mcq' ? Number(val) : null;
      UI.shown = true;
    }
    else if (a === 'next') {
      const ch = chapterOf(UI.book, UI.n), ok = UI.ok, st = cs(UI.book, UI.n);
      UI.shown = false; UI.picked = null; UI.ok = false; UI.fill = '';
      if (ok) UI.idx = ch.recall.every((_, k) => st.rc?.[k]?.ok) ? 0 : firstOpen(st, ch);
    }
    else if (a === 'reveal') { if (!stepOpen(UI.book, chapterOf(UI.book, UI.n), (UI.step || 'explain'))) return; UI.shown = true; UI.ticks = []; }
    else if (a === 'rewrite') { UI.shown = false; UI.ticks = []; }
    else if (a === 'tick') { const i = Number(D.i); UI.ticks[i] = !UI.ticks[i]; }
    else if (a === 'submit') {
      const ch = chapterOf(UI.book, UI.n), k = D.k, q = ch[k], ticks = q.pts.map((_, i) => !!UI.ticks[i]);
      if (!stepOpen(UI.book, ch, k)) return;
      const pass = submitWritten(UI.book, ch, k, ticks);
      if (pass) { api.toast(`+${XP.written + XP.tick * ticks.filter(Boolean).length} XP`); UI.shown = false; UI.ticks = []; }
      else { api.toast('Below the pass mark. Revise your answer and try again.'); UI.shown = false; UI.ticks = []; }
    }
    else if (a === 'finish') {
      const ch = chapterOf(UI.book, UI.n), text = getDraft('field').trim();
      if (text.length < MIN_FIELD || !stepOpen(UI.book, ch, 'field')) return;
      submitField(UI.book, ch, text); setDraft('field', '');
      api.toast(`Chapter complete +${XP.field + XP.chapter} XP`);
    }
    else if (a === 'review') { UI.screen = 'review'; UI.review = null; UI.fill = ''; }
    else if (a === 'test') { if (!startTest(Number(D.l))) api.toast('That test is not open yet'); }
    else if (a === 'gradeon') {
      const key = (UI.keyInput || document.getElementById('mgkey')?.value || '').trim();
      const model = (UI.modelInput || document.getElementById('mgmodel')?.value || '').trim();
      grader = { busy: true, error: '', note: 'Checking the key…' };
      api.render();
      connectKey(key, model).then(() => { UI.keyInput = ''; api.render(); });
      return;
    }
    else if (a === 'gradeoff') { writeLocal(KEY_KEY, ''); writeLocal(MODEL_KEY, ''); grader = { busy: false, error: '', note: 'Key removed from this device' }; }
    else if (a === 'grade') {
      const ch = chapterOf(UI.book, UI.n), k = D.k, q = ch[k], text = String(getDraft(k) || '').trim();
      if (!q || !stepOpen(UI.book, ch, k) || text.length < MIN_WRITTEN || UI.grade.busy) return;
      UI.grade = { busy: true, error: '', feedback: '', matched: null };
      api.render();
      gradeAnswer(k, q, text).then(res => {
        const need = Math.ceil(q.pts.length * 0.6), ticks = q.pts.map((_, i) => res.matched.includes(i)), pass = res.matched.length >= need;
        submitWritten(UI.book, ch, k, ticks, { grader: 'ai', matched: res.matched, feedback: res.feedback });
        UI.grade = { busy: false, error: '', feedback: res.feedback, matched: res.matched };
        api.toast(pass ? `Passed · ${res.matched.length} of ${q.pts.length} points` : `Not yet · ${res.matched.length} of ${q.pts.length} points`);
        api.render();
      }).catch(err => {
        UI.grade = { busy: false, error: String(err?.message || err || 'The grader could not be reached'), feedback: '', matched: null };
        api.render();
      });
      return;
    }
    else if (a === 'tans') { const val = D.fill ? (document.getElementById('mgfill')?.value || '') : D.v; if (D.fill && !norm(val)) return; answerTest(val); }
    else if (a === 'tnext') { advanceTest(); }
    else if (a === 'thome') { UI.screen = 'home'; UI.test = null; }
    else if (a === 'rans') {
      if (!UI.review || UI.review.shown) return;
      const q = UI.review, x = q.items[q.i], val = D.fill ? (document.getElementById('mgfill')?.value || '') : D.v;
      if (D.fill && !norm(val)) return;
      const ok = isRight(x.it, val);
      q.ok = ok; q.picked = x.it.t === 'mcq' ? Number(val) : null; q.shown = true; if (ok) q.right += 1;
      const sr = mind().sr; const cur = sr[x.id] || { box: 0 };
      sr[x.id] = { box: ok ? Math.min(cur.box + 1, INTERVALS.length - 1) : 0, due: addDays(dayKey(), INTERVALS[ok ? Math.min(cur.box + 1, INTERVALS.length - 1) : 0]), at: Date.now() };
      if (ok) award(`rv:${x.id}:${dayKey()}`, XP.review, bookOf(x.b.id).muscle, 'review');
      markAnswerToday();
      touch();
    }
    else if (a === 'rnext') { const q = UI.review; q.i += 1; q.shown = false; q.picked = null; UI.fill = ''; }
    api.render();
    scrollTo(0, 0);
  }

  function input(el) {
    const k = el.dataset.mgIn; if (k === 'fill' || k === 'tfill') { UI.fill = el.value; return; }
    if (k === 'key') { UI.keyInput = el.value.trim(); return; }
    if (k === 'model') { UI.modelInput = el.value.trim(); return; }
    setDraft(k, el.value);
    const c = document.getElementById('mgcount');
    if (c) {
      const min = k === 'field' ? MIN_FIELD : MIN_WRITTEN, len = el.value.trim().length;
      c.textContent = `${len} / ${min} characters minimum`;
      const btn = document.querySelector('[data-mg="reveal"],[data-mg="finish"]');
      if (btn) btn.disabled = len < min;
    }
  }

  /* ---------- merge for cloud sync: union of ledgers so no XP is lost ---------- */
  function merge(remote, local) {
    if (!remote) return local; if (!local) return remote;
    const m = Object.assign({}, remote);
    m.ledger = Object.assign({}, remote.ledger, local.ledger);
    const pick = (a = {}, b = {}, f) => { const o = Object.assign({}, a); for (const k of Object.keys(b)) if (!o[k] || f(b[k]) > f(o[k])) o[k] = b[k]; return o; };
    m.ch = pick(remote.ch, local.ch, x => Number(x.updatedAt) || 0);
    m.sr = pick(remote.sr, local.sr, x => Number(x.at) || 0);
    m.daily = Object.assign({}, remote.daily || {});
    for (const [day, localRow] of Object.entries(local.daily || {})) {
      const remoteRow = m.daily[day] || {};
      const ids = {};
      for (const row of [remoteRow, localRow]) {
        Object.assign(ids, row.answerIds || {});
        if (!row.answerIds) for (let i = 0; i < (Number(row.answers) || 0); i++) ids[`legacy:${i}`] = true;
      }
      m.daily[day] = { answerIds: ids, answers: Object.keys(ids).length };
    }
    const rt = remote.tests || {}, lt = local.tests || {}, mt = Object.assign({}, rt);
    for (const k of Object.keys(lt)) {
      const a = rt[k] || {}, b = lt[k] || {}, passed = a.passedAt || b.passedAt;
      const row = { ...a, ...b, attempt: Math.max(Number(a.attempt) || 0, Number(b.attempt) || 0), best: Math.max(Number(a.best) || 0, Number(b.best) || 0), at: Math.max(Number(a.at) || 0, Number(b.at) || 0), lockUntil: passed ? 0 : Math.max(Number(a.lockUntil) || 0, Number(b.lockUntil) || 0) };
      if (passed) row.passedAt = passed; else delete row.passedAt;
      mt[k] = row;
    }
    m.tests = mt;
    m.updatedAt = Math.max(Number(remote.updatedAt) || 0, Number(local.updatedAt) || 0);
    return m;
  }

  async function init(a) {
    api = a;
    document.addEventListener('input', e => { if (e.target?.dataset?.mgIn) input(e.target); });
    try {
      const r = await fetch('mindgym-data.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      DATA = await r.json();
      if (!UI.book && DATA?.books?.length) UI.book = DATA.books[0].id;
    } catch (e) {
      try { const r2 = await caches.match('mindgym-data.json'); DATA = r2 ? await r2.json() : null; } catch (e2) { DATA = null; }
      if (!DATA) loadError = 'Could not load the question bank. Open the app once online, then try again.';
      if (DATA?.books?.length && !UI.book) UI.book = DATA.books[0].id;
    }
    if (api.isActive()) api.render();
  }

  root.MindGym = {
    init, view, click, merge,
    answeredToday: () => {
      const row = mind().daily?.[dayKey()];
      return row?.answerIds ? Object.keys(row.answerIds).length : Math.max(0, Number(row?.answers) || 0);
    },
    markAnswerToday,
    _test: { isRight, levelOf, barOf, schedule, norm, testPool, pickItems, testInfo, startTest, answerTest, advanceTest, submitWritten, currentTest: () => UI.test, nextTestLevel, TEST_LOCK_MS, TEST_PASS, parseGrade, gradeAnswer, connectKey, pickModel, graderKey, graderModel, graderPanel },
    startQuiz: () => startTest(Math.max(1, levelOf(totalXp(), 50))),
  };
})(typeof window !== 'undefined' ? window : globalThis);

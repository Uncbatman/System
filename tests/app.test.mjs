import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const configText = fs.readFileSync(new URL('../public/program-config.js', import.meta.url), 'utf8');
const systemProgression = fs.readFileSync(new URL('../public/system-progression.js', import.meta.url), 'utf8');
const systemTrials = fs.readFileSync(new URL('../public/system-trials.js', import.meta.url), 'utf8');
const systemDashboard = fs.readFileSync(new URL('../public/system-dashboard.js', import.meta.url), 'utf8');
const systemApp = fs.readFileSync(new URL('../public/system-app.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const shadowArt = fs.readFileSync(new URL('../public/shadow-art.js', import.meta.url), 'utf8');

function createApp(saved, date = '2026-12-05T10:00:00Z', confirmResult = true) {
  const elements = new Map();
  const events = {};
  const storage = new Map([['sys90', JSON.stringify(saved)], ['sys90_mindkey', 'local-test-key']]);
  const createElement = () => ({ style: {}, dataset: {}, append() {}, remove() {}, textContent: '', innerHTML: '', value: '' });
  for (const id of ['app','systemLayer','pf','backupfile','programStart','f1','f2','f3','f4','siteNote','lk']) elements.set(id, createElement());
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [date])); }
    static now() { return new Date(date).getTime(); }
  }
  const context = vm.createContext({
    Date: FixedDate, Math, console, URL, Blob,
    document: {
      getElementById: id => elements.get(id) || null,
      querySelectorAll: () => [],
      querySelector: () => null,
      createElement,
      addEventListener: (name, handler) => { (events[name] ||= []).push(handler); },
      body: { append() {}, style: {} }
    },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    navigator: { onLine: true, storage: { persist: async () => true } },
    confirm: () => confirmResult, fetch: async () => ({ok:true,json:async()=>({})}),
    setTimeout: () => 1, clearTimeout() {}, addEventListener() {}, scrollTo() {},
    innerWidth:480, screen:{width:480}
  });
  context.window = context;
  vm.runInContext(configText, context);
  vm.runInContext(shadowArt, context);
  vm.runInContext(systemProgression, context);
  vm.runInContext(systemTrials, context);
  vm.runInContext(systemDashboard, context);
  vm.runInContext(systemApp, context);
  vm.runInContext(app.slice(0, app.indexOf('refreshHave().then(')), context);
  return { context, storage, evaluate: source => vm.runInContext(source, context) };
}

test('day 1 is 1 Dec 2026 and the old heuristic is gone', () => {
  assert.match(configText, /startDate:\s*'2026-12-01'/);
  assert.doesNotMatch(app, /adoptFreshStart|outreachQuestThroughDay|startFresh|Start fresh/i);
  assert.doesNotMatch(configText, /outreachQuestThroughDay|bossEveryDays|strengthWeekdays:\s*\[1,\s*3,\s*5\]/);
  const old = { startDate:'2026-10-24', link:'https://example.com', d:{4:{w:1}}, t:123, p:{4:1}, system:{rank:'C',events:[{id:'old'}]}, mind:{ledger:{old:{xp:99}}}, lib:{pdf:{t:'Book',n:200,m:20}}, rd:{4:{pdf:[10]}}, websites:[{id:'w1'}] };
  const appInstance = createApp(old);
  const state = appInstance.evaluate('S');
  assert.equal(state.startDate, '2026-12-01');
  assert.equal(state.link, 'https://example.com');
  assert.deepEqual([...Object.keys(state.d || {})], []);
  assert.equal(state.system, undefined);
  assert.equal(state.mind, undefined);
  assert.deepEqual([...Object.keys(state.lib)], ['pdf']);
  assert.equal(state.websites.length, 1);
  assert.equal(appInstance.storage.get('sys90_mindkey'), 'local-test-key');
  assert.match(appInstance.storage.get('sys90_before_import'), /2026-10-24/);
  const fresh = createApp({ startDate:'2026-12-01', d:{}, lib:{}, rd:{}, websites:[] }, '2026-12-01T10:00:00Z');
  assert.equal(fresh.evaluate('today'), 1);
});

test('declining the cycle migration does not prompt again', () => {
  const old = { startDate:'2026-10-24', link:'', d:{}, lib:{}, websites:[] };
  const appInstance = createApp(old, '2026-12-03T10:00:00Z', false);
  assert.equal(appInstance.evaluate('S.cycleMigrationChoice'), 'declined');
});

test('Saturday is rest and every non-rest day has only Strength and Mind Gym', () => {
  const appInstance = createApp({ startDate:'2026-12-01', d:{}, lib:{}, rd:{}, websites:[] });
  assert.deepEqual(appInstance.evaluate("rest(5)").valueOf() ? ['rest'] : [], ['rest']);
  assert.deepEqual([...appInstance.evaluate("keys(1)")], ['w','m']);
  assert.deepEqual([...appInstance.evaluate("keys(5)")], []);
  assert.doesNotMatch(app, /Bonus workout|Gate BOSS|Gate Boss|Outreach|Influence|Wealth/i);
});

test('Mind daily quest uses configurable reading and answer thresholds', () => {
  assert.match(configText, /mindReadingPagesPerDay:\s*15/);
  assert.match(configText, /mindAnswersPerDay:\s*5/);
  assert.match(app, /mindReadingPagesToday/);
  assert.match(app, /mindAnswersToday/);
  const state = { startDate:'2026-12-01', d:{}, lib:{}, rd:{3:{book:[...Array(15)].map((_,i)=>i+1)}}, mind:{daily:{'2026-12-03':{answers:5}}}, websites:[] };
  const appInstance = createApp(state, '2026-12-03T10:00:00Z');
  appInstance.evaluate('refreshMindDailyQuest()');
  assert.equal(appInstance.evaluate('S.d[3].m'), 1);
});

test('pushups show missed day 1 on day 2, exclude Saturday and today, and use 30 per day', () => {
  assert.match(configText, /pushupPenalty:\s*30/);
  assert.match(systemApp, /if \(api\.isRest\(day\)\)/);
  const appInstance = createApp({ startDate:'2026-12-01', d:{}, lib:{}, rd:{}, websites:[] }, '2026-12-07T10:00:00Z');
  const days = appInstance.evaluate('SYS.pushupModel().days.map(x => x.day)');
  assert.deepEqual([...days], [1,2,3,4,6]);
});

test('no Start fresh control remains in the UI', () => {
  assert.doesNotMatch(html, /Start fresh/i);
  assert.doesNotMatch(app, /startFresh|Start fresh/i);
  assert.match(html, /Mind/);
});

test('rank trials use Strength and Mind evidence only', () => {
  assert.match(configText, /chaptersCleared/);
  assert.match(configText, /fieldTests/);
  assert.match(configText, /fullWorkoutWeeks/);
  assert.match(configText, /unbrokenQuestDays/);
  assert.doesNotMatch(configText, /ideaApplied|ownerReplies|paidSites|totalKsh|influence|wealth/i);
});

test('Website Shadow Army is not present on Status and service worker cache is current', () => {
  assert.doesNotMatch(systemDashboard, /system-army-link/i);
  assert.match(sw, /sys-v15-strength-mind/);
  assert.match(sw, /mindgym-data\.json/);
});

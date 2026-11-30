import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const data = JSON.parse(fs.readFileSync(new URL('../public/mindgym-data.json', import.meta.url), 'utf8'));
const source = fs.readFileSync(new URL('../public/mindgym.js', import.meta.url), 'utf8');

function loadMindGym() {
  const context = vm.createContext({ window:{}, globalThis:{}, document:{ addEventListener(){} }, localStorage:{ getItem(){return null}, setItem(){}, removeItem(){} }, fetch:async()=>({ok:true,json:async()=>data}), caches:{match:async()=>null}, console, setTimeout, clearTimeout, Date, Math, scrollTo(){} });
  context.window = context;
  vm.runInContext(source, context);
  return context.MindGym;
}

async function initialize(MindGym, state) {
  await MindGym.init({
    state:() => state,
    save(){},
    render(){},
    toast(){},
    have(){return false},
    openAt(){},
    isActive(){return false}
  });
}

test('all four book banks are present and chapters have the required Field Test', () => {
  assert.deepEqual(data.books.map(b => b.id), ['aow','bs','mf','ts']);
  for (const book of data.books) {
    assert.ok(book.chapters.length > 0);
    for (const chapter of book.chapters) {
      assert.ok(chapter.field && chapter.field.trim(), `${book.id} chapter ${chapter.n} field test`);
      assert.ok(Array.isArray(chapter.recall));
      for (const item of chapter.recall) {
        if (item.t === 'mcq') assert.ok(Number.isInteger(item.a) && item.a >= 0 && item.a < item.o.length);
        if (item.t === 'fill') assert.ok(Array.isArray(item.a) && item.a.length);
        if (item.t === 'list') assert.ok(Array.isArray(item.items) && item.items.length && item.minCorrect >= 1);
      }
    }
  }
});

test('Becoming Supernatural page ranges and medical cautions are present', () => {
  const bs = data.books.find(b => b.id === 'bs');
  assert.deepEqual(bs.chapters.map(c => c.n), [1,2,3,4,5,6,7,8,9,10,11,12,13,14]);
  assert.deepEqual(bs.chapters.find(c => c.n === 1).pages, [30,55]);
  assert.deepEqual(bs.chapters.find(c => c.n === 14).pages, [374,389]);
  for (const n of [6,12,14]) assert.match(bs.chapters.find(c => c.n === n).caution, /medical advice|doctor/i);
});

test('Manifest and Ten Strategies ranges are mapped', () => {
  const mf = data.books.find(b => b.id === 'mf');
  assert.deepEqual(mf.chapters.map(c => c.pages), [[50,52],[53,55],[56,62],[63,65],[66,68],[69,75],[76,80]]);
  const ts = data.books.find(b => b.id === 'ts');
  assert.deepEqual(ts.chapters.map(c => c.pages), [[1,2],[2,2],[1,2]]);
});

test('claim steps award Critical Thinking XP and Ten Strategies chapter 3 overrides muscle', async () => {
  const claimBooks = data.books.flatMap(b => b.chapters.filter(c => c.claim).map(c => c.claim));
  assert.ok(claimBooks.length > 0);
  assert.ok(claimBooks.every(q => q.muscle === 'critical'));
  const ts = data.books.find(b => b.id === 'ts');
  assert.equal(ts.chapters.find(c => c.n === 3).muscle, 'critical');
  const MindGym = loadMindGym();
  const state = { mind:{ledger:{},ch:{},sr:{},tests:{}} };
  await initialize(MindGym,state);
  const chapter = ts.chapters.find(c => c.n === 3);
  MindGym._test.submitWritten('ts',chapter,'claim',chapter.claim.pts.map(()=>true));
  assert.ok(Object.values(state.mind.ledger).some(entry => entry.m === 'critical' && entry.xp > 0));
});

test('list recall answers and XP-ledger sync merge do not double-pay', () => {
  const MindGym = loadMindGym();
  const listItem = data.books.find(b => b.id === 'ts').chapters[0].recall.find(i => i.t === 'list');
  assert.equal(MindGym._test.isRight(listItem, '1. distraction\n2. problem reaction solution\n3. gradual\n4. deferring'), true);
  const remote = { ledger:{'q:1':{xp:5,m:'inner',at:1}}, ch:{}, sr:{}, tests:{}, updatedAt:10 };
  remote.daily = {'2026-12-01':{answers:2,answerIds:{one:true,two:true}}};
  const local = { ledger:{'q:1':{xp:5,m:'inner',at:1},'q:2':{xp:5,m:'inner',at:2}}, ch:{}, sr:{}, tests:{}, daily:{'2026-12-01':{answers:2,answerIds:{two:true,three:true}}}, updatedAt:20 };
  const merged = MindGym.merge(remote, local);
  assert.equal(Object.keys(merged.ledger).length, 2);
  assert.equal(merged.ledger['q:1'].xp, 5);
  assert.equal(merged.daily['2026-12-01'].answers, 3);
});

test('level-test pool draws recall questions from finished chapters in any book', async () => {
  const MindGym = loadMindGym();
  const state = { mind:{ledger:{},ch:{'bs:1':{done:1},'mf:1':{done:1},'ts:1':{done:1}},sr:{},tests:{}} };
  await initialize(MindGym,state);
  const pool = MindGym._test.testPool();
  assert.ok(pool.length > 0);
  assert.ok(pool.some(x => x.id.startsWith('bs:1:')));
  assert.ok(pool.some(x => x.id.startsWith('mf:1:')));
  assert.ok(pool.some(x => x.id.startsWith('ts:1:')));
});

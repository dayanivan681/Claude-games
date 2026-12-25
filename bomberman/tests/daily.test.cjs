// Run with node --test tests/daily.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = file => readFileSync(join(__dirname, '..', file), 'utf8');
const game = vm.createContext({});
for (const file of ['worlds', 'levels', 'daily']) vm.runInContext(source('js/' + file + '.js'), game);
const { Daily, LevelGen } = vm.runInContext('({ Daily, LevelGen })', game);
const codes = { EMPTY: 0, HARD: 1, SOFT: 2 };

test('each local calendar day has one reproducible course and five reachable stars', () => {
  const worlds = new Set();
  for (let i = 1; i <= 366; i++) {
    const { day, world } = Daily.today(new Date(2028, 0, i));
    assert.equal(Daily.today(new Date(2028, 0, i, 23, 59)).day, day);
    worlds.add(world.id);
    const make = () => Daily.course(day, world, 15, 13, codes);
    const { plan, stars } = make(), retry = make();
    assert.deepEqual(plan.grid, retry.plan.grid);
    assert.deepEqual([...stars], [...retry.stars]);
    assert.equal(stars.size, 5);
    for (const j of [16, 17, 18, 31, 46]) assert.equal(plan.grid[j], codes.EMPTY);
    const cleared = plan.grid.map(tile => tile === codes.SOFT ? codes.EMPTY : tile);
    const reachable = LevelGen.openFrom(cleared, 15, codes.EMPTY, 16);
    for (const j of stars) {
      assert.equal(plan.grid[j], codes.SOFT);
      assert.ok(reachable.has(j));
    }
  }
  assert.equal(worlds.size, 4);
});

test('offline cache contains the release assets and matches the page build', () => {
  const html = source('index.html'), worker = source('sw.js');
  const { CACHE, ASSETS } = vm.runInNewContext(worker + '\n({CACHE, ASSETS})', { self: { addEventListener() {} } });
  assert.ok(html.includes("const BUILD = '" + CACHE + "'"));
  for (const file of ASSETS) if (file !== './') assert.ok(source(file).length > 0);
  for (const file of ['arcade.css', 'js/daily.js', 'art/LilitaOne.ttf', 'art/bomblast.webp', 'art/icons.webp', 'art/isla.webp']) {
    assert.ok(ASSETS.includes('./' + file), file);
  }
});

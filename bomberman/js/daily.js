'use strict';
// Only the local calendar determines today's course. No network or account required.
const Daily = (() => {
  const count = 5, duration = 90;
  function today(date = new Date()) {
    const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    const label = date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
    return { day, label, world: WORLDS[CAMPAIGN[day % CAMPAIGN.length].world] };
  }
  // Spread stars across the board. Ties are resolved by the seeded shuffle.
  function course(day, world, cols, rows, codes) {
    const rng = makeRng(day * 7919);
    const plan = LevelGen.create({ cols, rows, codes, rules: world.levels, rng, density: 0.36,
      protect: [[1, 1], [1, 2], [2, 1], [1, 3], [3, 1]] });
    const blocks = LevelGen.cellsOf(plan, codes.SOFT, rng);
    const stars = new Set();
    const dist = (a, b) => Math.abs(a % cols - b % cols) + Math.abs(Math.floor(a / cols) - Math.floor(b / cols));
    const gap = j => Math.min(dist(j, cols + 1), ...Array.from(stars, k => dist(j, k)));
    for (const j of LevelGen.cellsOf(plan, codes.EMPTY, rng)) {
      if (blocks.length >= count) break;
      if (!plan.pool[j] && dist(j, cols + 1) > 3) { plan.grid[j] = codes.SOFT; blocks.push(j); }
    }
    while (stars.size < count) {
      const j = blocks.reduce((best, k) => gap(k) > gap(best) ? k : best);
      stars.add(j);
      blocks.splice(blocks.indexOf(j), 1);
    }
    return { stars, plan };
  }
  return { count, duration, today, course };
})();

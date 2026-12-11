'use strict';
// Game content: numbers and rules. Text lives in texts.js (window.TEXTS).

const ARENA = 2200;          // square arena side, world units
const ZONE_TIME = 170;       // seconds of waves before the boss of each zone
const W_MAX = 6, P_MAX = 5, SLOTS = 6;

const ZONES = [
  { id: 'economica', boss: 'reclinable', hazard: 'turbulencia', pool: [['comun', 0], ['veloz', 35], ['murcielago', 85], ['divisor', 130]], elite: 'gordo' },
  { id: 'cocina', boss: 'chef', hazard: 'carritos', pool: [['comun', 0], ['gordo', 20], ['tirador', 50], ['bomba', 90], ['veloz', 120]], elite: 'tirador' },
  { id: 'bodega', boss: 'maleta', hazard: 'oscuridad', pool: [['murcielago', 0], ['divisor', 25], ['comun', 40], ['bomba', 80], ['gordo', 110]], elite: 'divisor' },
  { id: 'ala', boss: 'turbo', hazard: 'viento', pool: [['veloz', 0], ['chispa', 20], ['murcielago', 50], ['tirador', 90], ['gordo', 120]], elite: 'chispa' },
  { id: 'cabina', boss: 'rey', hazard: 'alarma', pool: [['comun', 0], ['chispa', 15], ['tirador', 35], ['bomba', 60], ['gordo', 80], ['divisor', 100], ['veloz', 120]], elite: 'gordo' },
];

// hp, speed, contact damage, radius, xp, knockback resistance, ai
const ENEMIES = {
  comun:      { hp: 10, spd: 50, dmg: 8, r: 11, xp: 1, kbr: 0, ai: 'chase' },
  veloz:      { hp: 7, spd: 88, dmg: 6, r: 9, xp: 1, kbr: 0, ai: 'chase' },
  gordo:      { hp: 48, spd: 33, dmg: 14, r: 17, xp: 4, kbr: 0.6, ai: 'chase' },
  murcielago: { hp: 8, spd: 72, dmg: 6, r: 10, xp: 1, kbr: 0, ai: 'flutter' },
  tirador:    { hp: 16, spd: 42, dmg: 8, r: 11, xp: 2, kbr: 0.2, ai: 'shooter' },
  bomba:      { hp: 12, spd: 64, dmg: 0, r: 11, xp: 2, kbr: 0, ai: 'bomber' },
  tornillo:   { hp: 4, spd: 150, dmg: 5, r: 7, xp: 1, kbr: 0.5, ai: 'swarm' },
  divisor:    { hp: 26, spd: 44, dmg: 9, r: 14, xp: 2, kbr: 0.3, ai: 'splitter' },
  mini:       { hp: 6, spd: 74, dmg: 5, r: 8, xp: 1, kbr: 0, ai: 'chase' },
  chispa:     { hp: 15, spd: 56, dmg: 8, r: 11, xp: 2, kbr: 0.1, ai: 'spark' },
  ladron:     { hp: 70, spd: 96, dmg: 0, r: 12, xp: 0, kbr: 0.5, ai: 'thief' },
};

const BOSSES = {
  reclinable: { hp: 1300, spd: 52, dmg: 18, r: 36, ai: 'charger' },
  chef:       { hp: 2800, spd: 46, dmg: 20, r: 34, ai: 'potter' },
  maleta:     { hp: 4800, spd: 40, dmg: 22, r: 38, ai: 'leaper' },
  turbo:      { hp: 7000, spd: 70, dmg: 22, r: 34, ai: 'spinner' },
  rey:        { hp: 11000, spd: 55, dmg: 26, r: 42, ai: 'king' },
};

// Weapons: base stats, per-level deltas (level 2..6), paired passive for the evolution, evolution bonus.
const WEAPONS = {
  llave:      { icon: '🔧', evo: 'caja', base: { dmg: 14, cd: 1.25, amount: 1, area: 1, speed: 300, dur: 1, kb: 5 },
                up: [{ amount: 1 }, { dmg: 6 }, { area: 0.25, speed: 40 }, { amount: 1 }, { dmg: 8, cd: -0.2 }],
                evoB: { amount: 2, dmg: 12, area: 0.4, cd: -0.25 } },
  cacahuates: { icon: '🥜', evo: 'megafono', base: { dmg: 7, cd: 0.95, amount: 3, area: 1, speed: 430, dur: 0.42, pierce: 0, kb: 3 },
                up: [{ amount: 1 }, { dmg: 3 }, { cd: -0.15 }, { amount: 2 }, { pierce: 1, dmg: 3 }],
                evoB: { amount: 10, dmg: 6, pierce: 2, dur: 0.15 } },
  carrito:    { icon: '🛒', evo: 'botas', base: { dmg: 22, cd: 2.4, amount: 1, area: 1, speed: 330, dur: 1.1, kb: 12 },
                up: [{ dmg: 10 }, { area: 0.2 }, { amount: 1 }, { cd: -0.5 }, { dmg: 15, area: 0.2 }],
                evoB: { dmg: 20, dur: 2.5, area: 0.2 } },
  cafe:       { icon: '☕', evo: 'audifonos', base: { dmg: 6, cd: 2.6, amount: 1, area: 1, dur: 2.8, kb: 0 },
                up: [{ amount: 1 }, { area: 0.2 }, { dmg: 3 }, { dur: 0.8, amount: 1 }, { dmg: 4, area: 0.2 }],
                evoB: { dmg: 6, area: 0.6, dur: 1.5, amount: 1 } },
  cinta:      { icon: '🧻', evo: 'reloj', base: { dmg: 5, cd: 2.4, amount: 1, area: 1, dur: 5, kb: 0 },
                up: [{ amount: 1 }, { dur: 1.5 }, { dmg: 3 }, { area: 0.3 }, { amount: 1, dmg: 3 }],
                evoB: { dmg: 6, area: 0.5, amount: 1 } },
  extintor:   { icon: '🧯', evo: 'manual', base: { dmg: 9, cd: 2.0, amount: 1, area: 1, dur: 0.5, kb: 16 },
                up: [{ dmg: 3 }, { area: 0.2 }, { dur: 0.25 }, { cd: -0.3 }, { dmg: 5, area: 0.2 }],
                evoB: { dmg: 8, area: 0.4, dur: 0.4 } },
  helice:     { icon: '🌀', evo: 'expreso', base: { dmg: 10, cd: 3.2, amount: 2, area: 1, speed: 3.4, dur: 2.8, kb: 4 },
                up: [{ amount: 1 }, { area: 0.25 }, { dur: 0.6, speed: 0.6 }, { amount: 1 }, { dmg: 6 }],
                evoB: { amount: 2, dmg: 8, speed: 1.2 } },
  cinturon:   { icon: '🔔', evo: 'chaleco', base: { dmg: 12, cd: 2.6, amount: 1, area: 1, dur: 1, kb: 8 },
                up: [{ dmg: 5 }, { area: 0.2 }, { cd: -0.35 }, { dmg: 6, area: 0.15 }, { cd: -0.35, dmg: 8 }],
                evoB: { dmg: 14, area: 0.4 } },
  mascarilla: { icon: '😷', evo: 'pasaporte', base: { dmg: 24, cd: 2.2, amount: 2, area: 1, dur: 1, kb: 2 },
                up: [{ amount: 1 }, { dmg: 10 }, { area: 0.25 }, { amount: 2 }, { dmg: 14, cd: -0.3 }],
                evoB: { amount: 4, dmg: 16, area: 0.2 } },
  avion:      { icon: '✈️', evo: 'iman', base: { dmg: 11, cd: 1.2, amount: 1, area: 1, speed: 230, dur: 2.6, pierce: 0, kb: 3 },
                up: [{ amount: 1 }, { dmg: 5 }, { cd: -0.2 }, { amount: 1, pierce: 1 }, { dmg: 7 }],
                evoB: { amount: 3, dmg: 8, pierce: 2, cd: -0.3 } },
  almohada:   { icon: '💤', evo: 'reloj', base: { dmg: 13, cd: 3.0, amount: 1, area: 1, speed: 280, dur: 2.6, kb: 7 },
                up: [{ amount: 1 }, { dmg: 6 }, { dur: 0.8, speed: 40 }, { amount: 1 }, { dmg: 8, area: 0.2 }],
                evoB: { amount: 1, dmg: 12, area: 0.5, speed: 90 } },
  garras:     { icon: '🐾', evo: 'caja', base: { dmg: 16, cd: 1.1, amount: 1, area: 1, dur: 1, kb: 5 },
                up: [{ amount: 1 }, { dmg: 6 }, { area: 0.2 }, { cd: -0.15, dmg: 4 }, { dmg: 8, area: 0.2 }],
                evoB: { amount: 2, dmg: 14, area: 0.3 } },
};

// Passives: per-level effect on player stats.
const PASSIVES = {
  botas:     { icon: '👟', st: 'speed', per: 0.1, label: '+10% velocidad' },
  expreso:   { icon: '⚡', st: 'cd', per: -0.08, label: '-8% recarga' },
  caja:      { icon: '🧰', st: 'might', per: 0.1, label: '+10% daño' },
  manual:    { icon: '📕', st: 'armor', per: 1, label: '+1 armadura' },
  chaleco:   { icon: '🦺', st: 'maxHp', per: 0.2, label: '+20% vida máx.' },
  iman:      { icon: '🧲', st: 'magnet', per: 0.3, label: '+30% atracción' },
  audifonos: { icon: '🎧', st: 'area', per: 0.1, label: '+10% área' },
  pasaporte: { icon: '🛂', st: 'growth', per: 0.1, label: '+10% experiencia' },
  snack:     { icon: '🍪', st: 'regen', per: 0.3, label: '+0.3 vida/s' },
  reloj:     { icon: '⌚', st: 'dur', per: 0.12, label: '+12% duración' },
  megafono:  { icon: '📢', st: 'amount', per: 1, label: '+1 proyectil', max: 2 },
};

const CHARS = {
  pip:   { weapon: 'llave', mods: { might: 0.1 }, perk: '+10% daño', unlock: null },
  lola:  { weapon: 'carrito', mods: { maxHp: 0.25, armor: 1 }, perk: '+25% vida, +1 armadura', unlock: 'primer_vuelo' },
  michi: { weapon: 'garras', mods: { speed: 0.15, revive: 1 }, perk: '+15% velocidad, revive 1 vez', unlock: 'cocinero' },
  leo:   { weapon: 'avion', mods: { cd: -0.1, growth: 0.1 }, perk: '-10% recarga, +10% experiencia', unlock: 'aterrizaje' },
};

// Hangar (permanent upgrades bought with Millas)
const SHOP = [
  { id: 'vida', icon: '❤️', name: 'Fuselaje reforzado', desc: '+10% vida máx.', max: 5, cost: 80, st: 'maxHp', per: 0.1 },
  { id: 'fuerza', icon: '💪', name: 'Herramientas pro', desc: '+5% daño', max: 5, cost: 120, st: 'might', per: 0.05 },
  { id: 'armadura', icon: '🛡️', name: 'Uniforme grueso', desc: '+1 armadura', max: 3, cost: 180, st: 'armor', per: 1 },
  { id: 'vel', icon: '👟', name: 'Tenis de pista', desc: '+5% velocidad', max: 3, cost: 100, st: 'speed', per: 0.05 },
  { id: 'iman', icon: '🧲', name: 'Bolsillos grandes', desc: '+20% atracción', max: 3, cost: 90, st: 'magnet', per: 0.2 },
  { id: 'regen', icon: '🩹', name: 'Botiquín', desc: '+0.2 vida/s', max: 3, cost: 150, st: 'regen', per: 0.2 },
  { id: 'cd', icon: '⚡', name: 'Doble espresso', desc: '-3% recarga', max: 3, cost: 220, st: 'cd', per: -0.03 },
  { id: 'area', icon: '📐', name: 'Brazos largos', desc: '+5% área', max: 3, cost: 180, st: 'area', per: 0.05 },
  { id: 'xp', icon: '📘', name: 'Manual de vuelo', desc: '+5% experiencia', max: 5, cost: 120, st: 'growth', per: 0.05 },
  { id: 'codicia', icon: '🪙', name: 'Millas dobles', desc: '+10% millas', max: 5, cost: 100, st: 'greed', per: 0.1 },
  { id: 'cambios', icon: '🔄', name: 'Cambio de asiento', desc: '+1 cambio de opciones', max: 3, cost: 250, st: 'rerolls', per: 1 },
  { id: 'saltar', icon: '⏭️', name: 'Pase rápido', desc: '+1 saltar mejora', max: 2, cost: 200, st: 'skips', per: 1 },
  { id: 'revivir', icon: '🪂', name: 'Paracaídas', desc: '+1 revivir', max: 1, cost: 1200, st: 'revive', per: 1 },
];

const STAT_LABEL = { dmg: 'daño', cd: 's recarga', amount: 'proyectil', area: 'área', speed: 'velocidad', dur: 'duración', pierce: 'perforación', kb: 'empuje' };

function xpNeed(l) { return l < 20 ? 5 + (l - 1) * 9 : l < 40 ? 195 + (l - 20) * 13 : 455 + (l - 40) * 16; }

function upgradeText(d) {
  const parts = [];
  for (const k in d) {
    const v = d[k];
    if (k === 'cd') parts.push(v + ' s recarga');
    else if (k === 'amount') parts.push('+' + v + (v > 1 ? ' proyectiles' : ' proyectil'));
    else if (k === 'area') parts.push('+' + Math.round(v * 100) + '% área');
    else if (k === 'dur') parts.push('+duración');
    else if (k === 'speed') parts.push('+velocidad');
    else if (k === 'pierce') parts.push('+' + v + ' perforación');
    else parts.push('+' + v + ' ' + STAT_LABEL[k]);
  }
  return parts.join(', ');
}

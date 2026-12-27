#!/usr/bin/env node
/*
  merge-seed.mjs — deploy-time helper (not part of the site).
  Adds rows that exist in seed/db.json but not yet in data/db.json
  (brands by id, files by id) while keeping every existing record and
  its download counter untouched. Safe to run on every boot.
*/
import fs from 'node:fs';

const DB = 'data/db.json';
const SEED = 'seed/db.json';

if (!fs.existsSync(DB) || !fs.existsSync(SEED)) {
  console.log('merge-seed: nothing to do');
  process.exit(0);
}

const db = JSON.parse(fs.readFileSync(DB, 'utf8'));
const seed = JSON.parse(fs.readFileSync(SEED, 'utf8'));

db.brands = db.brands || [];
db.files = db.files || [];

// Brands are configuration, not user data: take the build's version so
// filters/attributes stay current. Files keep their stored records.
const seedBrands = seed.brands || [];
const seedIds = new Set(seedBrands.map((b) => b.id));
const byId = new Map(db.brands.map((b) => [b.id, b]));
let newBrands = 0;
for (const b of seedBrands) {
  if (!byId.has(b.id)) newBrands += 1;
  byId.set(b.id, b);
}
const kept = db.brands.filter((b) => !seedIds.has(b.id));
db.brands = seedBrands.concat(kept);

const byFileId = new Map(db.files.map((f) => [f.id, f]));
let newFiles = 0;
let demoChanged = 0;
for (const f of seed.files || []) {
  const existing = byFileId.get(f.id);
  if (!existing) {
    db.files.push(f);
    byFileId.set(f.id, f);
    newFiles += 1;
  } else if (f.demo !== undefined && existing.demo !== f.demo) {
    // only the demo marker is copied onto a stored row; counters and metadata stay
    existing.demo = f.demo;
    demoChanged += 1;
  }
}

if (newBrands || newFiles || demoChanged) {
  const tmp = DB + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB);
}
console.log(`merge-seed: +${newBrands} brands, +${newFiles} files, ${demoChanged} demo flags, total ${db.files.length} files`);

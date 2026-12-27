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

const brandIds = new Set(db.brands.map((b) => b.id));
let newBrands = 0;
for (const b of seed.brands || []) {
  if (!brandIds.has(b.id)) {
    db.brands.push(b);
    brandIds.add(b.id);
    newBrands += 1;
  }
}

const fileIds = new Set(db.files.map((f) => f.id));
let newFiles = 0;
for (const f of seed.files || []) {
  if (!fileIds.has(f.id)) {
    db.files.push(f);
    fileIds.add(f.id);
    newFiles += 1;
  }
}

if (newBrands || newFiles) {
  const tmp = DB + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB);
}
console.log(`merge-seed: +${newBrands} brands, +${newFiles} files, total ${db.files.length} files`);

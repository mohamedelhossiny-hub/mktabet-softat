#!/bin/sh
set -e
mkdir -p data/uploads
if [ ! -f data/db.json ]; then cp seed/db.json data/db.json; fi
if [ ! -f data/uploads/.seeded ]; then cp -n seed/uploads/* data/uploads/ 2>/dev/null || true; touch data/uploads/.seeded; fi
node merge-seed.mjs || true
exec node server.js

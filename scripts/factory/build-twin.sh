#!/usr/bin/env bash
# Factory Droid form of the twin builder: one droid per agent set. See scripts/factory/README.md.
set -euo pipefail
cd "$(dirname "$0")/../.."

if [[ ! -f twin/cards.json ]]; then
  echo "Missing twin/cards.json. Export the cards first (see scripts/factory/README.md)." >&2
  exit 1
fi
mkdir -p twin/generated

for set in architecture data docs; do
  echo "== $set agents =="
  droid exec --auto low -m claude-sonnet-5-5 -f "scripts/factory/prompts/$set.md"
done
echo "Done. Review twin/generated/ before using it."

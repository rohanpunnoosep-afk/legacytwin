#!/usr/bin/env bash
# Factory Droid form of the twin builder. See scripts/factory/README.md.
#   1. export the current rule cards from a running LegacyTwin
#   2. architecture droid, then data + docs droids in parallel
#   3. send the output to the app, which validates it and builds a new twin version (or rejects it)
set -euo pipefail
cd "$(dirname "$0")/../.."
LT_URL="${LT_URL:-http://localhost:3000}"
MODEL="${DROID_MODEL:-claude-sonnet-5-5}"
mkdir -p twin/generated

echo "== exporting rule cards from $LT_URL"
curl -sf "$LT_URL/api/state" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c=JSON.parse(s).cards;if(!c.length){console.error("No rule cards yet: load inputs first.");process.exit(1)}console.log(JSON.stringify(c,null,2))})' > twin/cards.json

run() { droid exec --auto low -m "$MODEL" -f "scripts/factory/prompts/$1.md" > "twin/generated/$1.log" 2>&1 && echo "   $1 droid done" || { echo "   $1 droid FAILED, see twin/generated/$1.log"; return 1; }; }

echo "== architecture droid"
run architecture
echo "== data + docs droids (parallel)"
run data & p1=$!
run docs & p2=$!
wait $p1 && wait $p2

echo "== validating and importing into the twin"
node -e '
const fs=require("fs"), g=f=>"twin/generated/"+f;
const body={architecture:JSON.parse(fs.readFileSync(g("architecture.json"))),seed:JSON.parse(fs.readFileSync(g("seed.json"))),docs:fs.readFileSync(g("docs.md"),"utf8")};
fetch(process.argv[1]+"/api/build/factory",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)})
 .then(async r=>{const j=await r.json();for(const c of j.checks??[])console.log(`   ${c.passed?"PASS":"FAIL"} ${c.label}${c.detail?" ("+c.detail+")":""}`);
  console.log(j.ok?`Twin v${j.version} built from Factory output.`:"Rejected: fix the failed checks above and rerun.");process.exit(j.ok?0:1)});
' "$LT_URL"

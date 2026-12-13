# Factory Droid builder

The offline form of the twin builder in `lib/builder`: one `droid exec` per agent set (architecture, data, docs).

## Run

1. Export the current rule cards from a running app (the `cards` field of `GET /api/state`):

   ```bash
   mkdir -p twin
   curl -s http://localhost:3000/api/state | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify(JSON.parse(s).cards,null,2)))' > twin/cards.json
   ```

2. Run the droids (needs the Factory CLI, already signed in):

   ```bash
   bash scripts/factory/build-twin.sh
   ```

Outputs land in `twin/generated/{architecture.json,seed.json,docs.md}` for review. The app does not load them; the in-app builder is the always-on form. Cards hold synthetic data only.

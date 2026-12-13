# Factory Droid builder

The builder's three agent sets (architecture, data, docs) as Factory Droids. The app checks their output before it becomes a twin: entity sets complete, rule params match the confirmed rule cards, seed keys unique and references intact, test fixtures present, docs cover every entity set. If any check fails, no build is made.

## Run

Needs the Factory CLI signed in (`droid`, then `/login`) and LegacyTwin running with rule cards loaded.

```bash
LT_URL=http://localhost:3000 bash scripts/factory/build-twin.sh
```

`DROID_MODEL` picks the model (default `claude-sonnet-5-5`). Outputs and droid logs land in `twin/generated/`. The new twin version shows on the board with `factory:*` entries in the agent log.

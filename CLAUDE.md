@AGENTS.md

# LegacyTwin
This project builds a digital twin of a legacy system (ERP first) so builders can test their code and agents without ever touching the confidential system.
Design such that I can host on Vercel: Next.js (TypeScript) app with API routes. Model calls go through Vercel AI Gateway (AI SDK `provider/model` strings). Builder agent sets run as Factory Droids (`droid exec`).
The spec lives in `docs/spec.md`. Read it before building.

# Rules
Do not build features unless necessary
Inspect current status of code to avoid building multiple functions that do similar things. instead create a generalization class/function.
The less code there is for the same output, the better the code is
Every LLM call must have a deterministic fallback so the demo runs with no API key.

## Regulation
- Do not expose my credentials or api keys online
- Never send customer/private data to external services in examples, tests, or logs; use synthetic data.
- The twin only ever holds synthetic data. Never load real records from a legacy system into it.
- Never append `Co-Authored-By: Claude ...` or `Claude-Session:` trailers to git
  commits. Write plain commit messages with no attribution trailers.

## Change Logging Protocol
- Do not skip this step — it is required after every coding task.
- After every coding task, append a new row to `docs/ChangeLog.csv`. Columns: Date, Time, SessionID, ChangeType, Component, Summary, FilesChanged, FilesAdded, TestResult, BreakingChange, PromptSummary, Notes. Never overwrite existing rows.

# Session log entry — 2026-11-28, the local demo: the tenant app's part

- **What happened:** the owner set Vercel aside and approved a local demo they can evaluate alone. Its overall plan lives outside this repository, because it starts private services. This repository's part is a local-only, one-click merchant sign-in link.
- **Key changes:** `docs/plans/2026-11-28-local-demo.md`, with one task. It supersedes #164 for now.
- **Artifacts:**
  - [D] The one-click sign-in link exists only when plain HTTP is allowed, so never in production, and checks the token for the store it is opened on — invalidates if a hosted demo needs it [medium] [2026-11-28]
- **Next steps:** build task 1.

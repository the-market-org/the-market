# Session log entry — 2026-11-28, events finish before the function ends

- **What happened:** the owner started a loop to finish the remaining features. The three plans for the prototype on Vercel are open (the-market#164, factory#11, commerce-agent#20). This is task 3 of the-market#164. It needs nothing from the owner, so it came first.
- **Checked:** Vercel's docs say `waitUntil` from `@vercel/functions` keeps a function alive for a promise after the reply, in Node and Edge, with the function's own time limit. The tenant app's delivery was not awaited, with a 5-second post timeout.
- **Key changes:**
  - `compose-events.ts`:
    - `composeEventDelivery` takes `keepAlive` and hands each delivery to it.
    - `buildFetchPoster({ timeoutMs, send })` replaces `postWithFetch`.
    - `readDeliveryTimeout` reads `EVENT_DELIVERY_TIMEOUT_MS`, which is 5,000 when unset or invalid.
  - `main.ts` uses `waitUntil` when `VERCEL` is `1`, and otherwise lets the promise run as before.
  - `@vercel/functions` 3.12.0 is pinned in `apps/server`.
- **Checks:**
  - 4 new tests: each delivery goes to `keepAlive` and posts; a failure is written, not thrown; the timeout setting; the poster's method, signal and error.
  - `pnpm test` gives 312 pass and 0 fail. The typecheck passes, and `pnpm install --frozen-lockfile` works.
- **Artifacts:** none new. This fixes the [E] in `2026-11-28-prototype-on-vercel-plan.md` once deployed.
- **Next steps:** task 4 of the-market#164, merchant sign-in by code.

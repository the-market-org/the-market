# Session log entry — 2026-11-28, the local-only sign-in link

- **What happened:** the owner approved the local demo plans (the-market#167, factory#12, commerce-agent#21). This is the tenant app's one task. It is built on #166, which reshaped the same sign-in code and is still open.
- **Key changes:** in `admin-routes.ts`:
  - `GET /admin/sign-in/link?token=…` exists only when plain HTTP is allowed (not production). It signs in through the same check as the forms, `signInWith`.
  - `signInWith` takes `fromLink`, which skips the `Origin` check that a GET can't carry. The token must still be this store's merchant's.
- **Checks:**
  - 3 new tests: 404 in production; this store's token gives 303 and the usual cookie; another store's token, or a made-up one, gives 401 with no cookie, and isn't echoed.
  - `pnpm test` gives 316 pass and 0 fail. The typecheck passes.
- **Artifacts:** none new. The plan's [D] holds.
- **Next steps:** the agent builds the first pages from the brief (commerce-agent#21, task 1).

## Later the same day: the link in a real browser
- **What happened:** in the first full local demo run, the link opened from the publisher's page (`localhost:4100`) set the cookie, but ended on the sign-in page. Opening `/admin` afterwards worked.
- **Cause:** the session cookie is `SameSite=Strict`, and a browser holds such a cookie back on the redirect that ends a cross-site click.
- **Key changes:** a link sign-in now answers 200 with the cookie and a page that moves on to `/admin` itself (`meta refresh` and a link). The forms keep their 303.
- **Checks:** the link test expects the page, with no token in it. `pnpm test` passes.
- **Artifacts:**
  - [E] A sign-in reached by a cross-site link lost its `SameSite=Strict` cookie on the redirect. fix: reply with a page that navigates on its own [medium] [2026-11-28]

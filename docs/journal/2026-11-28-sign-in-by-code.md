# Session log entry — 2026-11-28, merchant sign-in by emailed code

- **What happened:** task 4 of the-market#164. The merchant screen's only sign-in was a pasted token. It can now sign in with a code Supabase emails, entirely on the server. The owner also asked why the agent service would be a Vercel Function rather than "regular Vercel hosting". Corrected after the owner pointed out that Vercel hosts Node.js and Python apps directly. Vercel's backend docs show Express, Hono and FastAPI deployed with zero configuration by exporting the app, and say for each that Vercel "runs it on Vercel Functions with Fluid compute". So the regular deployment is the one planned, and its per-request limits (300 seconds, 250 MB) still apply. Option B in commerce-agent#20 is for keeping CrewAI.
- **Key changes:**
  - `apps/server/src/admin/admin-email-code.ts`: `buildEmailSignIn` calls `POST /auth/v1/otp { email, create_user: false }` and `POST /auth/v1/verify { type: "email", email, token }`. `buildAuthSender` sends the publishable key as `apikey`. There are also the email and code forms.
  - `admin-routes.ts`: with `emailSignIn`, sign-in shows the email form. `POST /admin/sign-in/code` sends a code. `POST /admin/sign-in/verify` turns it into a token, which is checked and set as the session cookie as before. The pasted-token form and route stay only when plain HTTP is allowed (not production). Both new posts need the store's own origin.
  - `compose.ts` and `main.ts`: `emailSignIn` is built when `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are set.
- **Checks:**
  - 5 new tests: the forms by mode; the code sent without creating a user, with the same words for any address; the right code signs in with the secure cookie; a wrong code shows Supabase's message, and another store's merchant gets no session; escaping and foreign origins.
  - `pnpm test` gives 313 pass and 0 fail. The typecheck passes.
- **Artifacts:**
  - [D] Asking for a code replies the same for any address ("if … is this store's merchant"), so the page doesn't reveal which addresses are merchants — invalidates if sign-up and sign-in merge [medium] [2026-11-28]
- **Next steps:**
  - The owner adds `{{ .Token }}` to Supabase's sign-in email template, and the tenant app's `SUPABASE_PUBLISHABLE_KEY`.
  - A real Supabase token also needs the-market#160 and `IDENTITY_KEYS_URL`.

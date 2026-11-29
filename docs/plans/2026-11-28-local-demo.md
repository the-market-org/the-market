# Work package 17 — The local demo: the tenant app's part

**For whoever implements this, human or AI:** one task, one pull request on `main`, at most 200 lines. No AI attribution anywhere.

**Goal:** in a local demo, the merchant signs in with one click, from a link the operator's tooling prints after creating a store. The demo's overall order and its other parts are planned outside this repository. This repository only adds the link, which is off in production.

**Owner decision, 2026-11-28:** localhost first, for evaluation. The Vercel plan (#164) is superseded.

```mermaid
sequenceDiagram
    actor M as Merchant
    participant S as Store (shop-x.localhost:3000)
    M->>S: GET /admin/sign-in/link?token=<merchant token>
    S->>S: NODE_ENV isn't production? token valid for THIS store (identity socket)?
    alt yes
        S-->>M: 303 /admin + merchant_session cookie
    else production
        S-->>M: 404
    else not this store's merchant
        S-->>M: 401 sign-in page
    end
```

## Review focus
1. In production the route doesn't exist (404). Task 1.
2. A token for another store gets no session. Task 1.
3. The cookie keeps its current rules: HttpOnly, SameSite=Strict, Path=/admin, and its lifetime from the token. Task 1.
4. The token in the address never appears on a page. Task 1.

### Task 1: a local-only sign-in link
`GET /admin/sign-in/link?token=…` is added beside the pasted-token form, only when plain HTTP is allowed, which is outside production. It checks the token exactly as the form does (`matches` for this store), then sets the session cookie and redirects to `/admin`. A refused token shows the sign-in page with 401.

The link is a GET, so it carries no `Origin` check. That is acceptable only because the route is off in production, and because a token for one store opens nothing on another.

Tests:
- in production, 404;
- a valid token for this store gives 303 and the cookie;
- another store's token gives 401 and no cookie;
- the page never echoes the token.

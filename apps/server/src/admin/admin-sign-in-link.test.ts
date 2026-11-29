import assert from "node:assert/strict";
import { test } from "node:test";
import { composeServer } from "../compose.ts";

const TOKENS: Record<string, { subject: string; tenantId: string; role: string }> = {
  "token-for-a": { subject: "merchant-a", tenantId: "tenant-a", role: "merchant" },
  "token-for-b": { subject: "merchant-b", tenantId: "tenant-b", role: "merchant" },
};

async function openLink(input: { allowLocalHttp: boolean; token: string }) {
  const registry = {
    tenancy: { resolveTenant: async (request: { host: string }) => ({ "shop-a.localhost": "tenant-a" })[request.host], findTenant: async () => ({ name: "Shop A" }) },
    catalog: { listProducts: async () => [] },
    pages: { findPage: async () => undefined },
    connections: { saveConnection: async () => ({ signingSecret: "" }), findConnection: async () => undefined, removeConnection: async () => {}, listMessages: async () => [] },
    changes: { createChangeSet: async () => ({}), addChangeItem: async () => ({}), listChangeSets: async () => [], findChangeSet: async () => undefined, moveChangeSet: async () => {} },
  };
  const app = await composeServer({ readUptime: () => 0, registry, capabilities: {}, merchantToken: "", identity: { verifyToken: async (request) => TOKENS[request.token] }, identityEnabled: true, allowLocalHttp: input.allowLocalHttp });
  const response = await app.request(`/admin/sign-in/link?token=${encodeURIComponent(input.token)}`, { headers: { host: "shop-a.localhost" } });
  return { status: response.status, location: response.headers.get("location"), cookie: response.headers.get("set-cookie") ?? "", html: await response.text() };
}

test("in production the link route doesn't exist", async () => {
  assert.equal((await openLink({ allowLocalHttp: false, token: "token-for-a" })).status, 404);
});

test("locally, this store's merchant token signs in with the usual session cookie, then moves on to /admin itself", async () => {
  const reply = await openLink({ allowLocalHttp: true, token: "token-for-a" });
  assert.equal(reply.status, 200, "a page, not a redirect: a SameSite=Strict cookie is held back on a cross-site redirect");
  assert.match(reply.html, /<meta http-equiv="refresh" content="0;url=\/admin">/);
  assert.ok(!reply.html.includes("token-for-a"));
  assert.match(reply.cookie, /^merchant_session=token-for-a; Path=\/admin; HttpOnly; SameSite=Strict/);
});

test("another store's token, or a made-up one, gets no session and isn't echoed", async () => {
  for (const token of ["token-for-b", "made-up-token"]) {
    const reply = await openLink({ allowLocalHttp: true, token });
    assert.equal(reply.status, 401);
    assert.equal(reply.cookie, "");
    assert.ok(!reply.html.includes(token));
    assert.match(reply.html, /That link is not for this store&#39;s merchant\.|That link is not for this store's merchant\./);
  }
});

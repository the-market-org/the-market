import assert from "node:assert/strict";
import { test } from "node:test";
import { composeServer } from "../compose.ts";
import { buildEmailSignIn, readAuthProblem } from "./admin-email-code.ts";
import type { SendRequest } from "./admin-email-code.ts";

const TOKENS: Record<string, { subject: string; tenantId: string; role: string }> = {
  "token-for-a": { subject: "merchant-a", tenantId: "tenant-a", role: "merchant" },
  "token-for-b": { subject: "merchant-b", tenantId: "tenant-b", role: "merchant" },
};

function buildSupabase(codes: Record<string, string>) {
  const sent: Array<{ url: string; body: unknown }> = [];
  const send: SendRequest = async (request) => {
    sent.push(request);
    const body = request.body as { email: string; token?: string };
    if (request.url.endsWith("/otp")) return { status: 200, data: {} };
    const token = codes[`${body.email}:${body.token}`];
    return token === undefined ? { status: 403, data: { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" } } : { status: 200, data: { access_token: token } };
  };
  return { sent, emailSignIn: buildEmailSignIn({ supabaseUrl: "https://project.supabase.co/", send, readProblem: readAuthProblem }) };
}

async function buildApp(input: { allowLocalHttp: boolean; codes?: Record<string, string> }) {
  const supabase = buildSupabase(input.codes ?? {});
  const registry = {
    tenancy: { resolveTenant: async (request: { host: string }) => ({ "shop-a.example": "tenant-a", "shop-b.example": "tenant-b" })[request.host], findTenant: async () => ({ name: "Shop A" }) },
    catalog: { listProducts: async () => [] },
    pages: { findPage: async () => undefined },
    connections: { saveConnection: async () => ({ signingSecret: "" }), findConnection: async () => undefined, removeConnection: async () => {}, listMessages: async () => [] },
    changes: { createChangeSet: async () => ({}), addChangeItem: async () => ({}), listChangeSets: async () => [], findChangeSet: async () => undefined, moveChangeSet: async () => {} },
  };
  const app = await composeServer({ readUptime: () => 0, registry, capabilities: {}, merchantToken: "", identity: { verifyToken: async (request) => TOKENS[request.token] }, identityEnabled: true, allowLocalHttp: input.allowLocalHttp, emailSignIn: supabase.emailSignIn });
  const post = async (path: string, form: string, origin = "https://shop-a.example") => {
    const response = await app.request(path, { method: "POST", headers: { host: "shop-a.example", origin, "content-type": "application/x-www-form-urlencoded" }, body: form });
    return { status: response.status, cookie: response.headers.get("set-cookie") ?? "", html: await response.text() };
  };
  const page = async () => (await app.request("/admin/sign-in", { headers: { host: "shop-a.example" } })).text();
  return { post, page, sent: supabase.sent };
}

test("the email form is shown, and in production the pasted-token form and its route are gone", async () => {
  const shop = await buildApp({ allowLocalHttp: false });
  const html = await shop.page();
  assert.match(html, /action="\/admin\/sign-in\/code"/);
  assert.doesNotMatch(html, /Merchant token/);
  assert.equal((await shop.post("/admin/sign-in", "token=token-for-a")).status, 404);
  assert.match(await (await buildApp({ allowLocalHttp: true })).page(), /Or with a token/);
});

test("asking for a code sends it without creating a user, and says the same whether or not the address is known", async () => {
  const shop = await buildApp({ allowLocalHttp: false });
  const reply = await shop.post("/admin/sign-in/code", "email=Owner%40shop-a.test");
  assert.equal(reply.status, 200);
  assert.deepEqual(shop.sent[0], { url: "https://project.supabase.co/auth/v1/otp", body: { email: "Owner@shop-a.test", create_user: false } });
  assert.match(reply.html, /If Owner@shop-a\.test is this store's merchant, a code is on its way\./);
  assert.match(reply.html, /<input type="hidden" name="email" value="Owner@shop-a\.test">/);
});

test("the right code signs the merchant in to their own store, with the session cookie", async () => {
  const shop = await buildApp({ allowLocalHttp: false, codes: { "owner@shop-a.test:123456": "token-for-a" } });
  const reply = await shop.post("/admin/sign-in/verify", "email=owner%40shop-a.test&code=123456");
  assert.equal(reply.status, 303);
  assert.match(reply.cookie, /^merchant_session=token-for-a; Path=\/admin; HttpOnly; SameSite=Strict; Secure/);
  assert.deepEqual(shop.sent[0]?.body, { type: "email", email: "owner@shop-a.test", token: "123456" });
});

test("a wrong code shows Supabase's message, and another store's merchant gets no session", async () => {
  const shop = await buildApp({ allowLocalHttp: false, codes: { "owner@shop-b.test:654321": "token-for-b" } });
  const wrong = await shop.post("/admin/sign-in/verify", "email=owner%40shop-b.test&code=000000");
  assert.equal(wrong.status, 401);
  assert.match(wrong.html, /Token has expired or is invalid/);
  const other = await shop.post("/admin/sign-in/verify", "email=owner%40shop-b.test&code=654321");
  assert.equal(other.status, 401);
  assert.equal(other.cookie, "");
  assert.match(other.html, /That address isn&#39;t this store&#39;s merchant\.|That address isn't this store's merchant\./);
});

test("an email is escaped, and a request from another origin sends nothing and signs nobody in", async () => {
  const shop = await buildApp({ allowLocalHttp: false, codes: { "owner@shop-a.test:123456": "token-for-a" } });
  const reply = await shop.post("/admin/sign-in/code", "email=%3Cb%3Ex%3C%2Fb%3E%40shop-a.test");
  assert.doesNotMatch(reply.html, /<b>x<\/b>/);
  const sentBefore = shop.sent.length;
  assert.equal((await shop.post("/admin/sign-in/code", "email=owner%40shop-a.test", "https://elsewhere.example")).status, 400);
  const verify = await shop.post("/admin/sign-in/verify", "email=owner%40shop-a.test&code=123456", "https://elsewhere.example");
  assert.equal(verify.status, 401);
  assert.equal(verify.cookie, "");
  assert.match(verify.html, /Sign in from this store/);
  assert.equal(shop.sent.length, sentBefore);
});

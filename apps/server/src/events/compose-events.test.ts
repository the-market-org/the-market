import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventHandler } from "@the-market/core";
import { DEFAULT_DELIVERY_TIMEOUT_MS, buildFetchPoster, composeEventDelivery, readDeliveryTimeout } from "./compose-events.ts";

test("every delivery is handed to keepAlive, so a host that ends functions after the reply lets it finish", async () => {
  const handlers = new Map<string, EventHandler>();
  const kept: Array<Promise<unknown>> = [];
  const posted: string[] = [];
  const registry = { connections: { findDeliveryTarget: async () => ({ eventsUrl: "https://agent.example/events", signingSecret: "signing-value", eventNames: ["orders.order.paid"] }) } };
  composeEventDelivery({
    registry,
    subscribeEvent: (eventName, handleEvent) => handlers.set(eventName, handleEvent),
    post: async (request) => void posted.push(request.url),
    readNow: () => 1_800_000_000_000,
    writeLine: () => {},
    keepAlive: (work) => void kept.push(work),
  });
  await handlers.get("orders.order.paid")?.({ tenantId: "tenant-a", orderId: "order-1" });
  assert.equal(kept.length, 1);
  await Promise.all(kept);
  assert.deepEqual(posted, ["https://agent.example/events"]);
});

test("a failed delivery is written, not thrown, inside what keepAlive receives", async () => {
  const handlers = new Map<string, EventHandler>();
  const kept: Array<Promise<unknown>> = [];
  const lines: string[] = [];
  composeEventDelivery({
    registry: { connections: { findDeliveryTarget: async () => ({ eventsUrl: "https://agent.example/events", signingSecret: "signing-value", eventNames: ["orders.order.paid"] }) } },
    subscribeEvent: (eventName, handleEvent) => handlers.set(eventName, handleEvent),
    post: async () => Promise.reject(new Error("status 500")),
    readNow: () => 1_800_000_000_000,
    writeLine: (line) => void lines.push(line),
    keepAlive: (work) => void kept.push(work),
  });
  await handlers.get("orders.order.paid")?.({ tenantId: "tenant-a", orderId: "order-1" });
  await Promise.all(kept);
  assert.ok(lines.some((line) => line.includes("status 500")));
});

test("the delivery timeout comes from EVENT_DELIVERY_TIMEOUT_MS, five seconds by default", () => {
  assert.equal(readDeliveryTimeout("280000"), 280_000);
  for (const value of [undefined, "", "soon", "-5", "1.5", "0"]) assert.equal(readDeliveryTimeout(value), DEFAULT_DELIVERY_TIMEOUT_MS);
});

test("the poster sends the event with its timeout and fails on a status other than 2xx", async () => {
  const sent: Array<{ url: string; init: RequestInit }> = [];
  const send = (async (url: string, init: RequestInit) => (sent.push({ url, init }), new Response("", { status: sent.length === 1 ? 200 : 503 }))) as typeof fetch;
  const post = buildFetchPoster({ timeoutMs: 280_000, send });
  await post({ url: "https://agent.example/events", headers: { "x-market-signature": "sha256=abc" }, bodyText: "{}" });
  assert.equal(sent[0]?.init.method, "POST");
  assert.ok(sent[0]?.init.signal instanceof AbortSignal);
  await assert.rejects(post({ url: "https://agent.example/events", headers: {}, bodyText: "{}" }), /status 503/);
});

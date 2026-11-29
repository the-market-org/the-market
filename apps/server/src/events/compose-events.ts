/**
 * Composition of event delivery: listens on the event bus and delivers each store event
 * to its agent connection. Delivery isn't awaited, because the event bus waits for its
 * handlers and a slow agent must never slow the store. It is handed to `keepAlive`, so a
 * host that ends functions after their reply (Vercel's `waitUntil`) still lets it finish.
 */
import { resolveService } from "@the-market/core";
import type { EventHandler, ModuleRegistry } from "@the-market/core";
import { deliverEvent, findWantedTarget, readEventTenant, signEventBody } from "./deliver-events.ts";
import type { DeliveryTarget, PostEvent } from "./deliver-events.ts";

export const DELIVERED_EVENTS: readonly string[] = Object.freeze(["catalog.product.created", "changes.change-set.moved", "orders.order.paid", "merchant.message.sent"]);

export function composeEventDelivery(input: {
  registry: ModuleRegistry;
  subscribeEvent: (eventName: string, handleEvent: EventHandler) => void;
  post: PostEvent;
  readNow: () => number;
  writeLine: (line: string) => void;
  keepAlive: (work: Promise<unknown>) => void;
}): void {
  const findDeliveryTarget = resolveService({ registry: input.registry, moduleName: "connections", serviceName: "findDeliveryTarget" }) as (request: { tenantId: string }) => Promise<DeliveryTarget | undefined>;
  for (const eventName of DELIVERED_EVENTS) {
    input.subscribeEvent(eventName, (payload) => {
      input.keepAlive(deliverEvent({
        eventName,
        payload,
        readTenant: readEventTenant,
        findTarget: (request) => findWantedTarget({ ...request, findDeliveryTarget }),
        post: input.post,
        sign: signEventBody,
        readNow: input.readNow,
        writeLine: input.writeLine,
      }).catch((error: unknown) => input.writeLine(`Event delivery failed: ${eventName}: ${(error as Error).message}`)));
    });
  }
}

export const DEFAULT_DELIVERY_TIMEOUT_MS = 5_000;

/** EVENT_DELIVERY_TIMEOUT_MS as a whole number of milliseconds, or five seconds when unset or not a positive number. */
export function readDeliveryTimeout(value: string | undefined): number {
  const milliseconds = Number(value);
  return Number.isInteger(milliseconds) && milliseconds > 0 ? milliseconds : DEFAULT_DELIVERY_TIMEOUT_MS;
}

/** Posts one event with `fetch`, failing after the timeout or on any status other than 2xx. */
export function buildFetchPoster(input: { timeoutMs: number; send: typeof fetch }): PostEvent {
  return async (request) => {
    const response = await input.send(request.url, { method: "POST", headers: request.headers, body: request.bodyText, signal: AbortSignal.timeout(input.timeoutMs) });
    if (!response.ok) {
      throw new Error(`status ${response.status}`);
    }
  };
}

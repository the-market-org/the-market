/** Entry point: reads the environment, builds the server and starts listening. */
import { buildAuthSender, buildEmailSignIn, readAuthProblem } from "./admin/admin-email-code.ts";
import { serve } from "@hono/node-server";
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isPrivateAddress } from "./apps/app-address.ts";
import { buildCheckedLookup, isLocalDevelopment, sendAppRequest } from "./apps/app-transport.ts";
import type { RequestFunction } from "./apps/app-transport.ts";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { composeModules } from "./compose-modules.ts";
import { composeSockets } from "./compose-sockets.ts";
import { waitUntil } from "@vercel/functions";
import { buildFetchPoster, composeEventDelivery, readDeliveryTimeout } from "./events/compose-events.ts";
import { composeServer } from "./compose.ts";

const port = Number(process.env.PORT ?? 3000);
const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined) {
  throw new Error("DATABASE_URL is not set. Add it to .env in the repository root.");
}
const { registry, capabilities, subscribeEvent } = await composeModules({ databaseUrl, environment: process.env });
const post = buildFetchPoster({ timeoutMs: readDeliveryTimeout(process.env.EVENT_DELIVERY_TIMEOUT_MS), send: fetch });
// On Vercel a function may end after its reply, so delivery is kept alive with waitUntil; elsewhere it simply runs.
const keepAlive = process.env.VERCEL === "1" ? waitUntil : (work: Promise<unknown>) => void work;
composeEventDelivery({ registry, subscribeEvent, post, readNow: Date.now, writeLine: (line) => console.log(line), keepAlive });
const merchantToken = process.env.MERCHANT_TOKEN ?? "";
const allowLocalHttp = process.env.NODE_ENV !== "production";
const sockets = composeSockets({
  environment: process.env,
  readNow: Date.now,
  writeLine: (line) => console.log(line),
  files: { writeFile, readFile, rm, mkdir },
  loadJson: async (url) => (await fetch(url)).json(),
});
const app = await composeServer({
  readUptime: () => process.uptime(),
  registry,
  capabilities,
  merchantToken,
  platformToken: process.env.PLATFORM_TOKEN ?? "",
  emailSignIn: process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY ? buildEmailSignIn({ supabaseUrl: process.env.SUPABASE_URL, send: buildAuthSender({ publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY, fetchJson: fetch }), readProblem: readAuthProblem }) : undefined,
  identity: sockets.identity,
  identityEnabled: sockets.identityEnabled,
  allowLocalHttp,
  appAccess: {
    sendRequest: (request) =>
      sendAppRequest({
        request,
        allowLocalHttp,
        isPrivate: isPrivateAddress,
        lookup: buildCheckedLookup({
          resolve: (hostname) => lookup(hostname, { all: true }),
          isPrivate: isPrivateAddress,
          allowPrivate: isLocalDevelopment({ url: new URL(request.url), allowLocalHttp }),
        }),
        timeoutMs: 5000,
        requestFor: (protocol) => (protocol === "https:" ? httpsRequest : httpRequest) as unknown as RequestFunction,
      }),
    lookupAddress: async (host) => (await lookup(host, { all: true }).catch(() => [])).map((entry) => entry.address),
    authoriser: sockets.authoriser,
  },
});

serve({ fetch: app.fetch, port }, (address) => {
  console.log(`the-market server listening on http://localhost:${address.port}`);
});

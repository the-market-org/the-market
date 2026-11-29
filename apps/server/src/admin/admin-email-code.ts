/**
 * Merchant sign-in with a code Supabase emails: `POST /auth/v1/otp` sends it (never creating a user),
 * `POST /auth/v1/verify` turns it into an access token, which the merchant screen then checks as any token.
 * Everything happens on the server, so the sign-in pages need no script.
 */
export type SendRequest = (request: { url: string; body: unknown }) => Promise<{ status: number; data: Record<string, unknown> }>;

export interface EmailSignIn {
  sendCode: (email: string) => Promise<void>;
  verifyCode: (request: { email: string; code: string }) => Promise<{ token: string } | { problem: string }>;
}

/** Supabase's message from an error reply, or the status when it gives none. */
export function readAuthProblem(reply: { status: number; data: Record<string, unknown> }): string {
  const message = [reply.data.msg, reply.data.error_description, reply.data.message].find((value) => typeof value === "string");
  return String(message ?? `Sign-in failed (status ${reply.status})`);
}

/** The two calls, over Supabase Auth's address and publishable key. */
export function buildEmailSignIn(input: { supabaseUrl: string; send: SendRequest; readProblem: typeof readAuthProblem }): EmailSignIn {
  const base = input.supabaseUrl.replace(/\/+$/, "");
  return {
    sendCode: async (email) => {
      await input.send({ url: `${base}/auth/v1/otp`, body: { email, create_user: false } });
    },
    verifyCode: async (request) => {
      const reply = await input.send({ url: `${base}/auth/v1/verify`, body: { type: "email", email: request.email, token: request.code } });
      const token = reply.data.access_token;
      return reply.status === 200 && typeof token === "string" ? { token } : { problem: input.readProblem(reply) };
    },
  };
}

/** Posts JSON to Supabase Auth with the publishable key on the `apikey` header. */
export function buildAuthSender(input: { publishableKey: string; fetchJson: typeof fetch }): SendRequest {
  return async (request) => {
    const response = await input.fetchJson(request.url, { method: "POST", headers: { apikey: input.publishableKey, "content-type": "application/json" }, body: JSON.stringify(request.body) });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: response.status, data: typeof data === "object" && data !== null ? data : {} };
  };
}

const field = (name: string, label: string, type: string) => `<label>${label} <input type="${type}" name="${name}" required></label>`;

export const EMAIL_FORM = `<h1>Sign in</h1><form method="post" action="/admin/sign-in/code">${field("email", "Email", "email")}<button>Email me a code</button></form>`;

/** The code form, carrying the email it was sent to. */
export function renderCodeForm(input: { email: string; escape: (text: string) => string; notice: string }): string {
  const email = input.escape(input.email);
  const notice = input.notice === "" ? "" : `<p>${input.escape(input.notice)}</p>`;
  return `<h1>Enter your code</h1>${notice}<p>If ${email} is this store's merchant, a code is on its way.</p><form method="post" action="/admin/sign-in/verify"><input type="hidden" name="email" value="${email}">${field("code", "Code", "text")}<button>Sign in</button></form>`;
}

// Shared fakes for the server-app handler tests. No DB, no network.
// Usage in a test file (vi.mock calls are hoisted, so they load this module lazily):
//   vi.mock("server-only", () => ({}));
//   vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
//   vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
import { vi } from "vitest";

export type TestSession = { user: { id: string; role: "user" | "admin"; [k: string]: unknown }; session: { id: string } } | null;

export const state = {
  session: null as TestSession,
  inserts: [] as { table: unknown; values: unknown }[],
  deletes: [] as unknown[],
  deleteWheres: [] as { table: unknown; cond: unknown }[],
  updates: [] as unknown[],
  sets: [] as unknown[],
  /** The `set` argument of every `insert(...).onConflictDoUpdate({ set })`. */
  conflictSets: [] as unknown[],
  result: [{ id: "trip-1" }] as unknown[],
};

export const signUpEmail = vi.fn(async () => ({ ok: true }));
// Mirrors `$context.password.verify`: the fake hash of `x` is `hashed:x`.
export const passwordVerify = vi.fn(async ({ password, hash }: { password: string; hash: string }) => hash === `hashed:${password}`);

export function reset() {
  state.session = null;
  state.inserts.length = 0;
  state.deletes.length = 0;
  state.deleteWheres.length = 0;
  state.updates.length = 0;
  state.sets.length = 0;
  state.conflictSets.length = 0;
  state.result = [{ id: "trip-1" }];
  signUpEmail.mockClear();
  passwordVerify.mockClear();
}

export const userSession = (id = "user-1"): TestSession => ({
  user: { id, role: "user", email: `${id}@test.dev` },
  session: { id: "s1" },
});
export const adminSession = (id = "admin-1"): TestSession => ({
  user: { id, role: "admin", email: `${id}@test.dev` },
  session: { id: "s1" },
});

// A chainable, awaitable query builder that records writes.
function chain(
  onValues?: (v: unknown) => void,
  onWrite?: () => void,
  onSet?: (v: unknown) => void,
  onWhere?: (cond: unknown) => void,
): unknown {
  const p: unknown = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === "then") {
        return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve(state.result).then(resolve, reject);
      }
      if (prop === "values") {
        return (v: unknown) => {
          onValues?.(v);
          return p;
        };
      }
      if (prop === "onConflictDoUpdate") {
        return (arg: { set?: unknown }) => {
          state.conflictSets.push(arg?.set);
          return p;
        };
      }
      if (prop === "set") {
        return (v: unknown) => {
          onSet?.(v);
          onWrite?.();
          return p;
        };
      }
      if (prop === "where" && onWhere) {
        return (cond: unknown) => {
          onWhere(cond);
          onWrite?.();
          return p;
        };
      }
      return () => {
        onWrite?.();
        return p;
      };
    },
    apply: () => p,
  });
  return p;
}

function makeDb() {
  const tx = {
    select: () => chain(),
    insert: (table: unknown) => chain((values) => state.inserts.push({ table, values })),
    update: (table: unknown) => chain(undefined, () => state.updates.push(table), (v) => state.sets.push(v)),
    delete: (table: unknown) => {
      state.deletes.push(table);
      return chain(undefined, undefined, undefined, (cond) => state.deleteWheres.push({ table, cond }));
    },
  };
  return { ...tx, transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) };
}

export function dbModule() {
  return { db: makeDb() };
}

export function authModule() {
  return {
    auth: {
      api: { getSession: vi.fn(async () => state.session), signUpEmail },
      $context: Promise.resolve({ password: { hash: async (p: string) => `hashed:${p}`, verify: passwordVerify } }),
    },
  };
}

export const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

export const get = (path: string) => new Request(`http://app.test${path}`, { headers: { cookie: "better-auth.session_token=x" } });

export const send = (method: string, path: string, body?: unknown) =>
  new Request(`http://app.test${path}`, {
    method,
    headers: { "content-type": "application/json", cookie: "better-auth.session_token=x" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const SESSION_COOKIE = "better-auth.session_token=x";

/** A multipart request: string fields plus an optional `photo` file (the browser sets the boundary header). */
export function sendForm(method: string, path: string, fields: Record<string, unknown>, photo?: File) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) for (const item of v) form.append(k, String(item));
    else form.set(k, String(v));
  }
  if (photo) form.set("photo", photo);
  return new Request(`http://app.test${path}`, { method, headers: { cookie: SESSION_COOKIE }, body: form });
}

const fileOf = (head: number[], size: number, name: string, type: string) => {
  const bytes = new Uint8Array(Math.max(size, head.length));
  bytes.set(head);
  return new File([bytes], name, { type });
};

/** A JPG by signature (ff d8 ff), `size` bytes long (default 1 KB). */
export const jpgFile = (size = 1024) => fileOf([0xff, 0xd8, 0xff, 0xe0], size, "cover.jpg", "image/jpeg");
/** A PNG by signature (89 50 4e 47), `size` bytes long (default 1 KB). */
export const pngFile = (size = 1024) => fileOf([0x89, 0x50, 0x4e, 0x47], size, "cover.png", "image/png");

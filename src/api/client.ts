import { createKifletClient, type Schema } from "@kiflet/api";
import { gzipSync, strToU8 } from "fflate";

import { after } from "@/domain/timers";

import { ApiError, NoAnswer } from "./errors";

/** A request, its answer read to the end, is given up after this. */
export const TIMEOUT_MS = 60_000;
/** A photo over a weak signal takes longer. Less than the sync's lease. */
export const UPLOAD_TIMEOUT_MS = 90_000;
/** Below this, gzip saves nothing worth its work. */
const GZIP_FROM = 1024;

export interface ApiOptions {
  /** The API's address, ending in /api/v1. */
  baseUrl: string;
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
  /** Which app is asking (docs/architecture.md, section 11). */
  app: { version: string; build: string; platform: string };
  /** The language the driver reads. */
  language(): string;
  /** What goes over the network, near enough: bodies, not headers. */
  onBytes?(up: number, down: number): void;
  /** Whether the server takes this version of the app, whenever an answer says. */
  onVersion?(taken: boolean): void;
}

type Answer<T> = { data?: T; error?: unknown; response: Response };

export type SignedIn = Awaited<ReturnType<Api["signIn"]>>;
export type Api = ReturnType<typeof createApi>;

/**
 * The backend's `driver` operations, typed by @kiflet/api. Each returns what
 * the server answered, or throws an ApiError (it refused) or a NoAnswer.
 */
export function createApi(options: ApiOptions) {
  // The timeout covers the answer's body too: a stalled one ends.
  async function roundTrip(input: Request | string, init: RequestInit, timeout: number) {
    const abort = new AbortController();
    const cancel = after(timeout, () => abort.abort());
    try {
      const answer = await options.fetch(input, { ...init, signal: abort.signal });
      return { answer, body: await answer.text() };
    } catch (cause) {
      const why = abort.signal.aborted ? "timed out" : "the network failed";
      throw new NoAnswer(why, { cause });
    } finally {
      cancel();
    }
  }

  const client = createKifletClient({
    baseUrl: options.baseUrl,
    headers: {
      "X-App-Version": options.app.version,
      "X-App-Build": options.app.build,
      "X-App-Platform": options.app.platform,
    },
    async fetch(request) {
      const { answer, body } = await roundTrip(request, {}, TIMEOUT_MS);
      options.onBytes?.(0, body.length);
      const { status, headers } = answer;
      return new Response(body || null, { status, headers });
    },
  });

  const send = (bytes: Uint8Array<ArrayBuffer>) => {
    options.onBytes?.(bytes.length, 0);
    return bytes;
  };
  const plain = (body: unknown) => send(strToU8(JSON.stringify(body)));
  const headers = (token?: string) => ({
    "Accept-Language": options.language(),
    ...(token && { Authorization: `Bearer ${token}` }),
  });

  /** The answer, when it is a good one or has the status `also`. */
  async function answered<T>(asked: Promise<Answer<T>>, also?: number) {
    let answer;
    try {
      answer = await asked;
    } catch (error) {
      if (error instanceof NoAnswer) throw error;
      throw new NoAnswer("the answer isn't JSON", { cause: error });
    }
    const { response } = answer;
    const fine = response.ok || response.status === also;
    if (fine || response.status === 426) options.onVersion?.(fine);
    if (!fine) throw refusal(response, answer.error);
    return answer;
  }
  async function take<T>(asked: Promise<Answer<T>>) {
    const { data } = await answered(asked);
    if (!data) throw new NoAnswer("the answer is empty");
    return data;
  }

  return {
    signIn: (body: { phone: string; pin: string; device_id: string }) =>
      take(
        client.POST("/driver/login", {
          body,
          bodySerializer: plain,
          headers: headers(),
        }),
      ),

    /** Texts a code to the number, if it is a driver's: the answer never says. */
    requestPinReset: (phone: string) =>
      take(
        client.POST("/driver/pin-reset/request", {
          body: { phone },
          bodySerializer: plain,
          headers: headers(),
        }),
      ),

    confirmPinReset: (body: {
      phone: string;
      code: string;
      pin: string;
      device_id: string;
    }) =>
      take(
        client.POST("/driver/pin-reset/confirm", {
          body,
          bodySerializer: plain,
          headers: headers(),
        }),
      ),

    changePin: (token: string, body: { current_pin: string; new_pin: string }) =>
      take(
        client.POST("/driver/pin", {
          body,
          bodySerializer: plain,
          headers: headers(token),
        }),
      ),

    signOut: (token: string) =>
      take(client.POST("/driver/logout", { headers: headers(token) })),

    /** Says where to notify this phone, for as long as this sign-in lasts. */
    registerPush: (token: string, body: Schema<"PushToken">) =>
      take(
        client.POST("/driver/push-token", {
          body,
          bodySerializer: plain,
          headers: headers(token),
        }),
      ),

    /** The config and its ETag, or null when `etag` still names it. */
    async config(etag: string | null) {
      const { data, response } = await answered(
        client.GET("/driver/config", {
          params: { header: etag ? { "If-None-Match": etag } : {} },
          headers: headers(),
        }),
        304,
      );
      if (!data) return null;
      // A proxy that compresses the answer marks its ETag as weak (`W/`); the
      // sync's config_etag never is.
      const tag = response.headers.get("ETag")?.replace(/^W\//, "") ?? null;
      return { config: data, etag: tag };
    },

    sync(token: string, body: Schema<"SyncRequest">) {
      const json = strToU8(JSON.stringify(body));
      const small = json.length < GZIP_FROM;
      return take(
        client.POST("/driver/sync", {
          body,
          bodySerializer: () => send(small ? json : gzipSync(json)),
          headers: { ...headers(token), ...(!small && { "Content-Encoding": "gzip" }) },
        }),
      );
    },

    prepareUploads: (token: string, files: Schema<"UploadFile">[]) =>
      take(
        client.POST("/driver/uploads", {
          body: { files },
          bodySerializer: plain,
          headers: headers(token),
        }),
      ),

    /** Puts a file where its ticket says, without the driver's token. */
    async upload(ticket: Schema<"UploadTicket">, bytes: Uint8Array<ArrayBuffer>) {
      const { method, headers, url } = ticket;
      const init = { method, headers, body: bytes };
      const { answer, body } = await roundTrip(url, init, UPLOAD_TIMEOUT_MS);
      options.onBytes?.(bytes.length, body.length);
      if (!answer.ok) throw refusal(answer, parsed(body));
    },
  };
}

function parsed(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

/** The API's error (`{ error: { code, message, … } }`), if it is one. */
function refusal(response: Response, body: unknown): ApiError {
  const wrapped = body as Partial<Schema<"Error">> | null | undefined;
  const error = typeof wrapped === "object" ? wrapped?.error : undefined;
  const seconds = Number(response.headers.get("Retry-After") ?? NaN);
  return new ApiError(
    response.status,
    error?.code ?? "",
    error?.message ?? `HTTP ${response.status}`,
    error?.fields,
    error?.request_id ?? response.headers.get("X-Request-Id") ?? "",
    seconds >= 0 ? seconds * 1000 : null,
  );
}

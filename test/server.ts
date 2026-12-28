import type { Schema } from "@kiflet/api";
import { gunzipSync, strFromU8 } from "fflate";

import type { ApiOptions } from "@/api/client";
import { defaultConfig } from "@/domain/config";

type SyncRequest = Schema<"SyncRequest">;
type SyncResponse = Schema<"SyncResponse">;
type Refusal = Omit<Schema<"SyncResult">, "client_id" | "kind" | "ok">;

interface Call {
  path: string;
  headers: Headers;
  body: unknown;
}

const json = (status: number, body: unknown, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });

export const errorBody = (code: string, message = code): Schema<"Error"> => ({
  error: { code, message, request_id: "req-1" },
});

/**
 * The backend, as far as the phone can tell. Its answers have the types of
 * `@kiflet/api`, so it can't drift from the version of the API the app uses.
 * How the real one judges each item is checked against the real one
 * (test/conformance).
 */
export class FakeServer {
  readonly calls: Call[] = [];
  /** What it says of an item, by client_id; the others it accepts. */
  readonly refusals = new Map<string, Refusal>();
  /** Items it has accepted, by client_id, however often they were sent. */
  readonly accepted = new Map<string, number>();
  /** What comes instead of its answer, once each, by the request's path. */
  private readonly instead: { path: string; act: () => Response }[] = [];
  private readonly parts: Partial<SyncResponse>[] = [];
  driverId = "driver-1";
  mustChangePin = false;
  clock = () => new Date("2026-11-20T08:00:00Z");
  config: Schema<"DriverConfig"> = {
    ...defaultConfig,
    moves: {
      assigned: [{ to: "in_transit", move: "start" }],
      in_transit: [{ to: "arrived", move: "arrived" }],
      delivered: [],
    },
    pod_from: ["arrived"],
  };
  etag = '"config-1"';
  private cursor = 0;

  /** Adds to its next answer to a sync; called twice, to the one after too. */
  next(part: Partial<SyncResponse>) {
    this.parts.push(part);
  }

  /** Refuses the next request to `path` whole. */
  refuse(path: string, status: number, code: string, headers = {}) {
    this.instead.push({ path, act: () => json(status, errorBody(code), headers) });
  }

  /** Answers the next request to `path` with something that isn't Kiflet's. */
  interrupt(path: string, act: () => Response) {
    this.instead.push({ path, act });
  }

  /** The next sync is done, and its answer lost on the way. */
  loseAnswer() {
    this.interrupt("/driver/sync", () => {
      this.sync(this.last<SyncRequest>("/driver/sync"));
      throw new TypeError("Network request failed");
    });
  }

  /** Something happens on the phone while the next sync is on its way. */
  meanwhile(act: () => void) {
    this.interrupt("/driver/sync", () => {
      act();
      return json(200, this.sync(this.last<SyncRequest>("/driver/sync")));
    });
  }

  noSignal(path = "/driver/sync") {
    this.interrupt(path, () => {
      throw new TypeError("Network request failed");
    });
  }

  /** The requests to a path, oldest first. */
  sent<T = SyncRequest>(path = "/driver/sync"): T[] {
    return this.calls.filter((call) => call.path === path).map((call) => call.body as T);
  }

  last<T>(path: string): T {
    const all = this.sent<T>(path);
    return all[all.length - 1] as T;
  }

  readonly fetch: ApiOptions["fetch"] = async (input, init) => {
    const request = new Request(input as Request, init);
    const path = new URL(request.url).pathname.replace("/api/v1", "");
    const bytes = new Uint8Array(await request.arrayBuffer());
    const zipped = request.headers.get("Content-Encoding") === "gzip";
    const text = strFromU8(zipped ? gunzipSync(bytes) : bytes);
    const isJson = request.headers.get("Content-Type") === "application/json";
    this.calls.push({
      path,
      headers: request.headers,
      body: isJson ? JSON.parse(text) : text,
    });
    const at = this.instead.findIndex((other) => other.path === path);
    if (at >= 0) return this.instead.splice(at, 1)[0]!.act();
    return this.answer(path, request.headers);
  };

  private answer(path: string, headers: Headers): Response {
    switch (path) {
      case "/driver/login":
      case "/driver/pin-reset/confirm":
        return json(200, {
          token: `token-of-${this.driverId}`,
          expires_at: "2027-01-19T08:00:00Z",
          must_change_pin: this.mustChangePin,
          driver: {
            id: this.driverId,
            name: "Abebe",
            phone: "0912345601",
            company: "Awash Freight",
          },
        });
      case "/driver/pin-reset/request":
        return json(200, { ok: true, message: "A code is on its way." });
      case "/driver/pin":
      case "/driver/logout":
      case "/driver/push-token":
        return json(200, { ok: true });
      case "/driver/config":
        if (headers.get("If-None-Match") === this.etag) {
          return new Response(null, { status: 304, headers: { ETag: this.etag } });
        }
        return json(200, this.config, { ETag: this.etag });
      case "/driver/sync":
        return json(200, this.sync(this.last<SyncRequest>(path)));
      case "/driver/uploads": {
        const { files } = this.last<Schema<"UploadRequest">>(path);
        const uploads = files.map(({ kind, md5 }) => ({
          id: md5,
          key: `key-of-${md5}`,
          kind,
          method: "PUT",
          url: `https://files.example/${md5}`,
          headers: { "Content-Type": "image/jpeg", "Content-MD5": md5 },
          expires_at: "2026-11-20T08:15:00Z",
          stored: false,
        }));
        return json(200, { uploads } satisfies Schema<"UploadTickets">);
      }
      default:
        return new Response(null, { status: 200 });
    }
  }

  private sync(request: SyncRequest): SyncResponse {
    const items = [
      ...(request.statuses ?? []).map((item) => ({ item, kind: "status" })),
      ...(request.pods ?? []).map((item) => ({ item, kind: "pod" })),
      ...(request.messages ?? []).map((item) => ({ item, kind: "message" })),
    ];
    const results = items.map(({ item: { client_id }, kind }) => {
      const refusal = this.refusals.get(client_id);
      if (!refusal) this.accepted.set(client_id, (this.accepted.get(client_id) ?? 0) + 1);
      return { client_id, kind, ok: !refusal, ...refusal };
    });
    return {
      server_time: this.clock().toISOString(),
      cursor: `cursor-${++this.cursor}`,
      full: !request.since,
      results,
      locations_stored: request.locations?.length ?? 0,
      shipments: [],
      removed: [],
      removed_shipment_ids: [],
      messages: [],
      config_etag: this.etag,
      ...this.parts.shift(),
    };
  }
}

/** A load as the server sends it. */
export function aLoad(
  change: Partial<Schema<"DriverShipment">> = {},
): Schema<"DriverShipment"> {
  return {
    id: "load-1",
    tracking_number: "ET-20261119-7K3M",
    ref: "7K3M",
    status: "assigned",
    priority: "normal",
    origin_city: "Modjo",
    origin_address: "Dry port",
    destination_city: "Hawassa",
    destination_address: "Industrial park",
    destination_precise: true,
    tolerance_m: 500,
    customer_name: "Hawassa Textile",
    customer_phone: "0911000001",
    consignee_name: "",
    consignee_phone: "",
    cargo: "Cotton",
    weight_kg: 12000,
    pieces: "152 bales",
    instructions: "",
    vehicle: "3-12345",
    eta: "2026-11-20T15:00:00Z",
    created_at: "2026-11-19T08:00:00Z",
    updated_at: "2026-11-20T07:00:00Z",
    recent_recipients: [],
    ...change,
  };
}

/** A message from the office. */
export function aMessage(
  change: Partial<Schema<"DriverMessage">> = {},
): Schema<"DriverMessage"> {
  return {
    id: "message-1",
    shipment_id: "load-1",
    tracking_number: "ET-20261119-7K3M",
    text: "Call the receiver first",
    from: "Dispatch",
    at: "2026-11-20T07:30:00Z",
    ...change,
  };
}

/** The driver, as the server has them. */
export function aProfile(
  change: Partial<Schema<"DriverProfile">> = {},
): Schema<"DriverProfile"> {
  return {
    id: "driver-1",
    name: "Abebe",
    phone: "0912345601",
    company: "Awash Freight",
    vehicle: "3-12345",
    must_change_pin: false,
    sms_number: "6060",
    office_phone: "0116000000",
    settings: { language: "", battery_saver: false, vibrate: true },
    ...change,
  };
}

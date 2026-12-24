import { usage } from "@/data/schema";

import { Phone } from "../../test/phone";
import { TIMEOUT_MS, createApi } from "./client";
import { ApiError, NoAnswer } from "./errors";

let phone: Phone;
beforeEach(() => {
  phone = new Phone();
});
const messages = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    client_id: `m${i}`,
    shipment_id: "load-1",
    text: "በመንገድ ላይ ነኝ",
  }));

test("every request says which app asks, and in which language", async () => {
  await phone.api.sync("secret", {});
  await phone.api.config(null);
  for (const { headers } of phone.server.calls) {
    expect(headers.get("X-App-Version")).toBe("0.1.0");
    expect(headers.get("X-App-Build")).toBe("1");
    expect(headers.get("X-App-Platform")).toBe("android");
    expect(headers.get("Accept-Language")).toBe("am");
  }
  const [sync, config] = phone.server.calls;
  expect(sync?.headers.get("Authorization")).toBe("Bearer secret");
  expect(config?.headers.get("Authorization")).toBeNull();
});

test("a large sync goes compressed, and arrives whole", async () => {
  await phone.api.sync("t", { messages: messages(1) });
  await phone.api.sync("t", { messages: messages(100) });
  const encodings = phone.server.calls.map((c) => c.headers.get("Content-Encoding"));
  expect(encodings).toEqual([null, "gzip"]);
  expect(phone.server.sent()[1]).toEqual({ messages: messages(100) });
});

test("the data used is counted, by day", async () => {
  await phone.api.sync("t", { messages: messages(100) });
  phone.wait(24 * 60 * 60 * 1000);
  await phone.api.config(null);
  const [first, second] = phone.db.select().from(usage).all();
  expect(first?.day).toBe("2026-11-20");
  // Compressed: a hundred messages are far more than this.
  expect(first?.bytesUp).toBeGreaterThan(100);
  expect(first?.bytesUp).toBeLessThan(2000);
  expect(second).toMatchObject({ day: "2026-11-21", bytesUp: 0 });
  expect(second?.bytesDown).toBeGreaterThan(500);
});

test("a refusal carries the server's code, fields and request ID", async () => {
  phone.server.interrupt("/driver/login", () =>
    Response.json(
      {
        error: {
          code: "validation_error",
          message: "Enter an Ethiopian mobile number",
          fields: { phone: "Enter an Ethiopian mobile number" },
          request_id: "req-9",
        },
      },
      { status: 400, headers: { "Retry-After": "30" } },
    ),
  );
  const refused = phone.api.signIn({ phone: "1", pin: "1", device_id: "d" });
  await expect(refused).rejects.toBeInstanceOf(ApiError);
  await expect(refused).rejects.toMatchObject({
    status: 400,
    code: "validation_error",
    fields: { phone: "Enter an Ethiopian mobile number" },
    requestId: "req-9",
    retryAfterMs: 30_000,
  });
});

test("an answer that isn't Kiflet's is no answer, or a refusal without a code", async () => {
  phone.server.interrupt("/driver/sync", () => new Response("<html>Welcome</html>"));
  await expect(phone.api.sync("t", {})).rejects.toBeInstanceOf(NoAnswer);
  phone.server.interrupt("/driver/sync", () => new Response(""));
  await expect(phone.api.sync("t", {})).rejects.toBeInstanceOf(NoAnswer);
  phone.server.interrupt("/driver/sync", () => new Response("Bad", { status: 502 }));
  await expect(phone.api.sync("t", {})).rejects.toMatchObject({ status: 502, code: "" });
});

test("the config is fetched again only when it has changed", async () => {
  const first = await phone.api.config(null);
  expect(first).toMatchObject({ etag: '"config-1"', config: { max_photos: 3 } });
  expect(await phone.api.config('"config-1"')).toBeNull();
  phone.server.etag = '"config-2"';
  expect((await phone.api.config('"config-1"'))?.etag).toBe('"config-2"');
});

test("a request, or an answer that stalls, is given up after a minute", async () => {
  jest.useFakeTimers();
  try {
    const stalled = (_: unknown, init?: RequestInit) => {
      const aborted = new Promise<never>((_, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      );
      return Promise.resolve({ text: () => aborted } as unknown as Response);
    };
    const api = createApi({
      baseUrl: "https://kiflet.example/api/v1",
      fetch: stalled,
      app: { version: "0", build: "0", platform: "android" },
      language: () => "en",
    });
    const given = expect(api.sync("t", {})).rejects.toThrow("timed out");
    await jest.advanceTimersByTimeAsync(TIMEOUT_MS);
    await given;
  } finally {
    jest.useRealTimers();
  }
});

import { getMeta } from "@/data/meta";
import { diagLog, positions } from "@/data/schema";
import { isTooOld } from "@/data/version";
import { signIn, signedInDriver } from "@/session/session";

import { Driver, MINUTE } from "../../test/driver";
import { takeLease } from "./lease";

let phone: Driver;
beforeEach(async () => {
  phone = await Driver.signedIn();
});

describe("the trip", () => {
  test("a day of positions goes over several syncs, oldest first", async () => {
    await phone.receive({});
    phone.drive(4500);
    phone.drive(3, "driver-2");
    await phone.sync();
    const sent = phone.server.sent().slice(1);
    expect(sent.map((request) => request.locations?.length)).toEqual([2000, 2000, 500]);
    expect(sent[0]?.locations?.[0]).toMatchObject({
      client_id: "driver-1-p0",
      speed: 60,
    });
    // Another driver's stay, for when they sign in again.
    const left = phone.db.select().from(positions).all();
    expect(left.map((p) => p.driverId)).toEqual(["driver-2", "driver-2", "driver-2"]);
  });

  test("on a weak signal the batches are smaller", async () => {
    await phone.receive({});
    phone.drive(600);
    phone.server.noSignal();
    phone.server.noSignal();
    await phone.sync();
    await phone.sync();
    expect(phone.state.weak).toBe(true);
    await phone.sync();
    const sizes = phone.server.sent().map((request) => request.locations?.length);
    expect(sizes).toEqual([0, 600, 600, 500, 100]);
    expect(phone.state).toMatchObject({ weak: false, failures: 0 });
  });

  test("a slow round trip means a weak signal", async () => {
    phone.server.interrupt("/driver/config", () => new Response(null, { status: 304 }));
    const answer = phone.api.sync;
    phone.api.sync = async (...args) => {
      const answered = await answer(...args);
      phone.wait(11_000);
      return answered;
    };
    await phone.sync();
    expect(phone.state.weak).toBe(true);
  });

  test("too large for the server: half as much, until it fits", async () => {
    await phone.receive({});
    phone.drive(900);
    phone.server.refuse("/driver/sync", 413, "too_large");
    phone.server.refuse("/driver/sync", 413, "too_large");
    await phone.sync();
    const sizes = phone.server.sent().map((request) => request.locations?.length);
    expect(sizes).toEqual([0, 900, 500, 250, 250, 250, 150]);
    expect(phone.state.halvings).toBe(0); // all of it went: whole batches again
  });

  test("a request that can't be made smaller waits like any failure", async () => {
    await phone.receive({});
    phone.depart();
    phone.server.refuse("/driver/sync", 413, "too_large");
    expect(await phone.sync()).toBe(30_000);
    expect(phone.waiting).toBe(1);
  });
});

describe("when the server can't be reached, or refuses", () => {
  test("the waits grow to ten minutes, and a success ends them", async () => {
    const waits: unknown[] = [];
    for (let i = 0; i < 7; i++) {
      phone.server.noSignal();
      waits.push(await phone.sync());
    }
    expect(waits).toEqual([30_000, 60_000, 120_000, 300_000, 600_000, 600_000, 600_000]);
    expect(await phone.sync()).toBe(MINUTE);
    phone.server.noSignal();
    expect(await phone.sync()).toBe(30_000);
  });

  test("a timer waits its turn; the network coming back doesn't", async () => {
    phone.server.noSignal();
    await phone.sync();
    phone.wait(10_000);
    expect(await phone.sync("due")).toBe(20_000);
    expect(phone.server.sent()).toHaveLength(1);
    expect(await phone.sync("woken")).toBe(MINUTE);
    expect(phone.server.sent()).toHaveLength(2);
  });

  test("a clock set back doesn't make the wait last for hours", async () => {
    phone.server.noSignal();
    await phone.sync();
    phone.wait(-3 * 60 * MINUTE);
    expect(await phone.sync("due")).toBe(MINUTE);
  });

  test("a fault of the server's, and an answer cut off, change nothing", async () => {
    await phone.receive({});
    phone.depart();
    phone.server.refuse("/driver/sync", 500, "internal");
    await phone.sync();
    expect(phone.state).toMatchObject({ trouble: "server", failures: 1 });
    phone.server.interrupt("/driver/sync", () => new Response('{"results": [{"cl'));
    await phone.sync();
    expect(phone.state).toMatchObject({ trouble: "no_answer", failures: 2 });
    phone.server.interrupt("/driver/sync", () => Response.json({ results: [null] }));
    await phone.sync();
    expect(phone.state).toMatchObject({ trouble: "server", failures: 3 });
    expect(phone.waiting).toBe(1);
    expect(phone.load()).toMatchObject({ status: "in_transit", pending: true });
  });

  test("too many requests: as long as it says, even as the network comes back", async () => {
    phone.server.refuse("/driver/sync", 429, "rate_limited", { "Retry-After": "45" });
    expect(await phone.sync()).toBe(45_000);
    expect(phone.state.trouble).toBe("busy");
    expect(await phone.sync("woken")).toBe(45_000);
    expect(phone.server.sent()).toHaveLength(1);
  });

  test.each([
    ["paused", 403, "tenant_suspended"],
    ["update", 426, "app_too_old"],
  ])(
    "%s: everything is kept, and it asks every 10 minutes",
    async (trouble, status, code) => {
      await phone.receive({});
      phone.depart();
      phone.server.refuse("/driver/sync", status, code);
      expect(await phone.sync()).toBe(10 * MINUTE);
      expect(phone.state.trouble).toBe(trouble);
      expect(signedInDriver(phone.db)).toBe("driver-1");
      expect(await phone.sync("woken")).toBe(10 * MINUTE);
      phone.wait(10 * MINUTE);
      await phone.sync("due");
      expect(phone.waiting).toBe(0);
      expect(phone.state.trouble).toBeNull();
    },
  );

  test("too old: once Kiflet is updated, it asks as soon as it is opened", async () => {
    await phone.receive({});
    phone.depart();
    phone.server.refuse("/driver/sync", 426, "app_too_old");
    await phone.sync();
    expect(isTooOld(phone.db, phone.appVersion)).toBe(true);

    phone.appVersion = "0.2.0";
    expect(isTooOld(phone.db, phone.appVersion)).toBe(false);
    expect(await phone.sync("woken")).toBe(MINUTE);
    expect(phone.waiting).toBe(0);
  });

  test("too old, but taken after all: it is so no longer", async () => {
    phone.server.refuse("/driver/sync", 426, "app_too_old");
    await phone.sync();
    phone.wait(10 * MINUTE);
    phone.server.noSignal(); // no answer says nothing of it
    await phone.sync();
    expect(isTooOld(phone.db, phone.appVersion)).toBe(true);
    await phone.sync();
    expect(isTooOld(phone.db, phone.appVersion)).toBe(false);
  });

  test.each([
    [401, "unauthorized"], // signed out elsewhere, or the PIN was reset
    [403, "forbidden"], // deactivated
  ])("signed out (%i): the token goes, the driver's work stays", async (status, code) => {
    await phone.receive({ status: "arrived" });
    phone.deliver();
    phone.server.refuse("/driver/sync", status, code);
    expect(await phone.sync()).toBeNull();
    expect(phone.tokens.kept).toBeNull();
    expect(signedInDriver(phone.db)).toBeNull();
    expect(phone.waiting).toBe(1);
    expect(await phone.sync()).toBeNull();

    await signIn(phone, "0912345601", "2580");
    await phone.sync();
    expect(phone.waiting).toBe(0);
    expect(phone.lastSent.since).toBe("cursor-1"); // it carries on from there
  });

  test("a Wi-Fi's sign-in page doesn't sign the driver out", async () => {
    const page = () => new Response("<html>Buy a voucher</html>", { status: 401 });
    phone.server.interrupt("/driver/sync", page);
    expect(await phone.sync()).toBe(30_000);
    expect(signedInDriver(phone.db)).toBe("driver-1");
    phone.server.interrupt("/driver/sync", () => new Response("<html></html>"));
    await phone.sync();
    expect(phone.state.trouble).toBe("no_answer");
  });

  test("the driver signing in again meanwhile keeps their new session", async () => {
    phone.server.interrupt("/driver/sync", () => {
      phone.tokens.kept = { driverId: "driver-1", token: "a newer one" };
      return Response.json({ error: { code: "unauthorized" } }, { status: 401 });
    });
    await phone.sync();
    expect(phone.tokens.kept?.token).toBe("a newer one");
    expect(signedInDriver(phone.db)).toBe("driver-1");
  });
});

describe("two engines on one phone", () => {
  test("only one syncs at a time", async () => {
    await phone.receive({});
    const id = phone.depart();
    const [first, second] = await Promise.all([phone.sync(), phone.sync()]);
    expect(phone.server.accepted.get(id)).toBe(1);
    expect(first).toBe(MINUTE);
    expect(second).toBe(2 * MINUTE); // until the lease is over, at most
  });

  test("one that died holds the other back two minutes, whatever the clock", async () => {
    takeLease(phone.db, "dead", phone.now());
    expect(await phone.sync()).toBe(2 * MINUTE);
    phone.wait(-60 * MINUTE);
    expect(await phone.sync()).toBe(MINUTE);
    takeLease(phone.db, "dead", phone.now());
    phone.wait(2 * MINUTE);
    expect(await phone.sync()).toBe(MINUTE);
  });

  test("the lease is given back after a failure", async () => {
    phone.server.noSignal();
    await phone.sync();
    expect(getMeta(phone.db, "lease")).toBeNull();
  });
});

test("the log tells what happened, and nothing of the customer or the token", async () => {
  await phone.receive({});
  phone.server.refusals.set(phone.depart(), {
    code: "stale",
    message: "Hawassa Textile",
  });
  phone.server.refuse("/driver/sync", 500, "internal");
  await phone.sync();
  await phone.sync();
  const log = phone.db.select().from(diagLog).all();
  expect(log.map(({ kind }) => kind)).toEqual(["signed_in", "sync_failed", "refused"]);
  expect(log[1]?.detail).toBe("500 internal req-1");
  const words = JSON.stringify(log);
  for (const secret of ["Hawassa", "0911", "token"]) expect(words).not.toContain(secret);
});

import { effective } from "./load";
import type { OutboxEntry, OutboxItem } from "./outbox";

const at = (time: string) => new Date(`2026-11-20T${time}Z`);
const load = { ref: "7K3M", status: "assigned", statusReason: null, deliveredAt: null };

function item(entry: OutboxEntry, time = "08:00"): OutboxItem {
  return {
    ...entry,
    clientId: time,
    shipmentId: "load-1",
    recordedAt: at(time),
    sendAfter: null,
    sms: null,
  };
}
const to = (status: string, reason = "", time?: string) =>
  item({ kind: "status", payload: { to: status, reason, note: "", place: null } }, time);
const delivered = (time: string) =>
  item(
    {
      kind: "pod",
      payload: {
        recipientName: "Almaz",
        recipientPhone: "",
        notes: "",
        locationReason: "",
        place: null,
      },
    },
    time,
  );

test("with nothing waiting, a load is as the server has it", () => {
  expect(effective(load, [])).toEqual({ ...load, pending: false });
});

test("the driver's moves show at once, and as waiting", () => {
  expect(effective(load, [to("in_transit")])).toEqual({
    ...load,
    status: "in_transit",
    pending: true,
  });
});

test("moves apply in the order they were made, whatever the clock said", () => {
  const seen = effective(load, [
    to("in_transit", "", "11:00"),
    to("delayed", "traffic", "09:00"),
  ]);
  expect(seen).toMatchObject({ status: "delayed", statusReason: "traffic" });
});

test("moving on clears the reason for the delay", () => {
  const late = { ...load, status: "delayed", statusReason: "traffic" };
  expect(effective(late, [to("in_transit")]).statusReason).toBeNull();
});

test("a delivery shows as delivered at its own time", () => {
  const stuck = { ...load, status: "issue", statusReason: "breakdown" };
  expect(effective(stuck, [delivered("10:30")])).toMatchObject({
    status: "delivered",
    statusReason: null,
    deliveredAt: at("10:30"),
    pending: true,
  });
});

test("a message leaves the load as it is", () => {
  const message = item({ kind: "message", payload: { text: "On my way" } });
  expect(effective(load, [message])).toEqual({ ...load, pending: false });
});

import { loadOf } from "@/data/loads";
import { draftOwner } from "@/data/drafts";
import { waitingFor } from "@/data/outbox";
import { drafts, files } from "@/data/schema";

import { Phone } from "../../test/phone";
import { deliver } from "./deliver";

const form = {
  recipientName: " አልማዝ በቀለ ",
  recipientPhone: "0911234567",
  notes: "",
  locationReason: "",
};
let phone: Phone;
let load: string;
beforeEach(() => {
  phone = new Phone();
  load = phone.addLoad({ status: "arrived" });
});

function addFile(id: string, kind: "photo" | "signature", shipmentId = load) {
  const { driverId, clock: takenAt } = phone;
  const file = { uri: `file:///${id}`, bytes: 1, md5: id, takenAt };
  phone.db
    .insert(files)
    .values({ id, driverId, owner: draftOwner(shipmentId), kind, ...file })
    .run();
}
function startDraft(shipmentId = load) {
  addFile(`photo-${shipmentId}`, "photo", shipmentId);
  addFile(`signature-${shipmentId}`, "signature", shipmentId);
  const { driverId, clock: updatedAt } = phone;
  phone.db.insert(drafts).values({ driverId, shipmentId, form, updatedAt }).run();
}
const save = (change = {}) =>
  deliver(phone, { shipmentId: load, form: { ...form, ...change }, place: null });
const waiting = () => waitingFor(phone.db, phone.driverId, load);
const owners = () =>
  phone.db.select({ owner: files.owner }).from(files).orderBy(files.id).all();

test("a saved delivery takes over the draft's files, and the draft goes", () => {
  startDraft();
  phone.addLoad({ id: "load-2" });
  startDraft("load-2");
  const id = save();

  expect(loadOf(phone.db, phone.driverId, load)).toMatchObject({
    status: "delivered",
    deliveredAt: phone.clock,
    pending: true,
  });
  expect(waiting()).toMatchObject([
    {
      clientId: id,
      kind: "pod",
      payload: { recipientName: "አልማዝ በቀለ" },
      sendAfter: null,
    },
  ]);
  const other = { owner: draftOwner("load-2") };
  // photo-load-1, photo-load-2, signature-load-1, signature-load-2
  expect(owners()).toEqual([{ owner: id }, other, { owner: id }, other]);
  const left = phone.db.select({ load: drafts.shipmentId }).from(drafts).all();
  expect(left).toEqual([{ load: "load-2" }]);
});

test("a second tap gets the same delivery", () => {
  startDraft();
  const id = save();
  expect(save()).toBe(id);
  expect(waiting()).toHaveLength(1);
});

test.each([
  ["name", { recipientName: "  " }],
  ["note", { locationReason: "other" }],
])("without its %s, nothing is saved and the draft stays", (missing, change) => {
  startDraft();
  expect(() => save(change)).toThrow(missing);
  expect(waiting()).toEqual([]);
  expect(phone.db.select().from(drafts).all()).toHaveLength(1);
  expect(phone.syncs).toEqual([]);
});

test("a delivery needs a signature; photos are optional", () => {
  addFile("photo", "photo");
  expect(() => save()).toThrow("signature");
  addFile("signature", "signature");
  save();
  expect(waiting()).toHaveLength(1);
});

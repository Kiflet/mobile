import { draftLoads, draftOf } from "@/data/drafts";
import { files } from "@/data/schema";

import { Driver } from "../../test/driver";
import { deliver } from "./deliver";
import { addToDraft, dropDraft, removePhoto, saveDraft, type NewFile } from "./draft";

const at = new Date("2026-11-21T09:00:00Z");
const file = (kind: NewFile["kind"], uri: string, minute = 0): NewFile => ({
  kind,
  uri,
  bytes: 10,
  md5: `md5-${uri}`,
  takenAt: new Date(at.getTime() + minute * 60_000),
  place: kind === "photo" ? { lat: 8.54, lng: 39.27 } : null,
});

let phone: Driver;
const draft = (id = "load-1") => draftOf(phone.db, phone.driverId, id);
const allFiles = () => phone.db.select().from(files).all();

beforeEach(async () => {
  phone = await Driver.signedIn();
  await phone.receive({ id: "load-1" }, { id: "load-2" });
});

test("the first change begins it, and each keeps what the others wrote", () => {
  expect(draft()).toBeNull();
  saveDraft(phone, "load-1", { recipientName: "Girma" });
  saveDraft(phone, "load-1", { strokes: [{ w: 3, h: 2, points: [[1, 1]] }] });
  saveDraft(phone, "load-1", { notes: "Gate 2" });
  expect(draft()?.form).toEqual({
    recipientName: "Girma",
    recipientPhone: "",
    notes: "Gate 2",
    locationReason: "",
    strokes: [{ w: 3, h: 2, points: [[1, 1]] }],
  });
  expect(draft("load-2")).toBeNull();
  expect(draftLoads(phone.db, phone.driverId)).toEqual(new Set(["load-1"]));
  expect(draftLoads(phone.db, "driver-2")).toEqual(new Set());
});

test("a photo begins one too, and they keep the order they were taken in", () => {
  addToDraft(phone, "load-1", file("photo", "second", 2));
  addToDraft(phone, "load-1", file("photo", "first", 1));
  expect(draft()?.photos.map(({ uri }) => uri)).toEqual(["first", "second"]);
  expect(draft()?.photos[0]).toMatchObject({ lat: 8.54, lng: 39.27, md5: "md5-first" });
  expect(draft()?.signature).toBeNull();
});

test("signing again replaces the signature, and gives back its file to delete", () => {
  saveDraft(phone, "load-1", { strokes: [{ w: 3, h: 2, points: [[1, 1]] }] });
  expect(addToDraft(phone, "load-1", file("signature", "one"))).toEqual([]);
  expect(draft()?.form.strokes).toEqual([]);
  expect(addToDraft(phone, "load-1", file("photo", "photo"))).toEqual([]);
  expect(addToDraft(phone, "load-1", file("signature", "two"))).toEqual(["one"]);
  expect(draft()?.signature?.uri).toBe("two");
  expect(allFiles()).toHaveLength(2);
});

test("a photo is removed only from its own load's draft", () => {
  addToDraft(phone, "load-1", file("photo", "mine"));
  const { id } = draft()!.photos[0]!;
  expect(removePhoto(phone, "load-2", id)).toEqual([]);
  expect(removePhoto(phone, "load-1", id)).toEqual(["mine"]);
  expect(draft()?.photos).toEqual([]);
});

test("thrown away, it leaves nothing of itself and nothing else changed", () => {
  addToDraft(phone, "load-1", file("photo", "photo"));
  addToDraft(phone, "load-1", file("signature", "signature", 1));
  addToDraft(phone, "load-2", file("photo", "other"));
  expect(dropDraft(phone, "load-1").sort()).toEqual(["photo", "signature"]);
  expect(draft()).toBeNull();
  expect(allFiles().map(({ uri }) => uri)).toEqual(["other"]);
  expect(dropDraft(phone, "load-1")).toEqual([]);
});

test("a delivery already saved can't lose its files to a draft's removal", () => {
  addToDraft(phone, "load-1", file("photo", "photo"));
  addToDraft(phone, "load-1", file("signature", "signature"));
  saveDraft(phone, "load-1", { recipientName: "Girma" });
  const form = { ...draft()!.form };
  deliver(phone, { shipmentId: "load-1", form, place: null });
  expect(draft()).toBeNull();
  expect(dropDraft(phone, "load-1")).toEqual([]);
  expect(allFiles()).toHaveLength(2);
});

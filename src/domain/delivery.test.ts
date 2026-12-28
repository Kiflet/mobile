import {
  checkPlace,
  emptyForm,
  isMobile,
  likelyRecipients,
  NOTES_MOST,
  problemsOf,
  withNote,
} from "./delivery";

const near = { signed: true, far: false };
const form = { ...emptyForm, recipientName: "Almaz" };

describe("what stands in the way of saving", () => {
  test("nothing, with a name and a signature", () => {
    expect(problemsOf(form, near)).toEqual([]);
  });

  test("each thing missing, in the order of the screen", () => {
    const blank = { ...emptyForm, recipientName: "  ", recipientPhone: "12" };
    expect(problemsOf(blank, { signed: false, far: true })).toEqual([
      "reason",
      "name",
      "phone",
      "signature",
    ]);
  });

  test("away from the drop-off, another reason needs words", () => {
    const other = { ...form, locationReason: "other" };
    expect(problemsOf(other, { signed: true, far: true })).toEqual(["note"]);
    expect(problemsOf({ ...other, notes: "Gate shut" }, { ...near, far: true })).toEqual(
      [],
    );
    // Chosen before the truck moved closer: it doesn't count any more.
    expect(problemsOf(other, near)).toEqual([]);
  });
});

test.each([
  ["0912345601", true],
  ["0712 345 601", true],
  ["+251 91 234 5601", true],
  ["251-912-345-601", true],
  ["912345601", true],
  ["0112345601", false],
  ["091234560", false],
  ["09123456011", false],
  ["Almaz", false],
])("%s is a mobile number: %s", (number, is) => {
  expect(isMobile(number)).toBe(is);
});

test("suggests whom the load names, then who received there before, each once", () => {
  const recent_recipients = ["Girma Wolde", " girma wolde ", "Sara", "PK12 yard"];
  const named = { consignee_name: "PK12 yard", customer_name: "Habesha Steel" };
  expect(likelyRecipients({ ...named, recent_recipients })).toEqual([
    "PK12 yard",
    "Girma Wolde",
    "Sara",
  ]);
  expect(likelyRecipients({ customer_name: "Habesha Steel" })).toEqual(["Habesha Steel"]);
  expect(likelyRecipients({})).toEqual([]);
});

test("a ready-made note is added once, and never past what the server keeps", () => {
  const security = withNote("", "Left with security");
  expect(security).toBe("Left with security");
  expect(withNote(security, "Damaged")).toBe("Left with security\nDamaged");
  expect(withNote(security, "Left with security")).toBe(security);
  expect(withNote("x".repeat(NOTES_MOST), "Damaged")).toHaveLength(NOTES_MOST);
});

describe("the place, compared with the drop-off", () => {
  const load = { destination_lat: 8.54, destination_lng: 39.27, tolerance_m: 500 };
  const north = (metres: number) => ({ lat: 8.54 + metres / 111_195, lng: 39.27 });

  test("near up to what the company allows, and far beyond it", () => {
    expect(checkPlace(load, north(120))).toMatchObject({ is: "near" });
    expect(checkPlace(load, north(498))).toMatchObject({ is: "near" });
    const far = checkPlace(load, north(2400));
    expect(far.is).toBe("far");
    expect("metres" in far && Math.round(far.metres / 10) * 10).toBe(2400);
  });

  test("unknown without a fix, and nothing to say without a pin", () => {
    expect(checkPlace(load, null)).toEqual({ is: "unknown" });
    expect(checkPlace({ ...load, destination_lat: null }, north(0))).toEqual({
      is: "unpinned",
    });
  });
});

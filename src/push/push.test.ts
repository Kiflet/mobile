import { pushOf, screenOf } from "./push";

describe("reading a push", () => {
  test("what the server sends", () => {
    const data = {
      type: "load_cancelled",
      load_id: "a",
      ref: "7K3M",
      reason: "cancelled",
    };
    expect(pushOf(data)).toEqual({ type: "load_cancelled", loadId: "a", ref: "7K3M" });
    expect(pushOf({ type: "message" })).toEqual({
      type: "message",
      loadId: null,
      ref: "",
    });
  });

  // The app's own have no data; anyone may start the app with anything.
  test.each([null, undefined, "message", 7, {}, { type: 7 }])("%j is not one", (data) => {
    expect(pushOf(data)).toBeNull();
  });

  test("fields that aren't what they should be are left out", () => {
    const push = pushOf({ type: "load_assigned", load_id: { a: 1 }, ref: 4 });
    expect(push).toEqual({ type: "load_assigned", loadId: null, ref: "" });
  });
});

describe("what a tap opens", () => {
  const params = { id: "a", ref: "7K3M" };
  test.each([
    ["load_assigned", "a", { pathname: "/loads/[id]", params }],
    ["load_changed", "a", { pathname: "/loads/[id]", params }],
    ["load_cancelled", "a", null], // Home has the notice
    ["message", "a", { pathname: "/loads/[id]/messages", params }],
    ["message", null, "/messages"],
    ["load_assigned", null, null],
    ["newer_than_the_app", "a", { pathname: "/loads/[id]", params }],
    ["newer_than_the_app", null, null],
  ])("%s about load %s", (type, loadId, screen) => {
    expect(screenOf({ type, loadId, ref: "7K3M" })).toEqual(screen);
  });
});

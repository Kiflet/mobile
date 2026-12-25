import { townOf, wayTo, weightOf } from "./details";

test("the way there is to the office's pin", () => {
  const way = wayTo({ destination_lat: 8.9, destination_lng: 38.7 });
  expect(way[0]).toBe("geo:8.9,38.7?q=8.9,38.7");
  expect(way[1]).toMatch(/^https:.*destination=8\.9,38\.7$/);
});

test("without a pin, to the address, whatever is in it", () => {
  const way = wayTo({
    destination_address: "Gate 3 & 4, ቃሊቲ",
    destination_city: "Addis Ababa",
    destination_lat: null,
  });
  const words = encodeURIComponent("Gate 3 & 4, ቃሊቲ, Addis Ababa, Ethiopia");
  expect(way[0]).toBe(`geo:0,0?q=${words}`);
  expect(way[1]).toContain(`query=${words}`);
  expect(wayTo({ destination_address: "", destination_city: "" })).toEqual([]);
});

test("a load is called by its town, else its address, else its reference", () => {
  const named = (json: unknown) => townOf({ json, ref: "7K3M" });
  expect(named({ destination_city: "Adama", destination_address: "Gate 3" })).toBe(
    "Adama",
  );
  expect(named({ destination_city: "", destination_address: "Gate 3" })).toBe("Gate 3");
  expect(named(null)).toBe("7K3M");
});

test.each([
  [850, "kg", "850"],
  [0.5, "kg", "0.5"],
  [1000, "tonnes", "1"],
  [12500, "tonnes", "12.5"],
  [18_000, "tonnes", "18"],
])("%d kg", (kg, unit, n) => expect(weightOf(kg)).toEqual({ unit, n }));

test("no weight is no weight, not 0 kg", () => {
  expect(weightOf(0)).toBeNull();
  expect(weightOf(undefined)).toBeNull();
});

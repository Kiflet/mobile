import { defaultConfig, type Config } from "./config";
import { buttonsFor, isLeftOver, mayDeliver, reasonsFor } from "./moves";

const to = (...codes: string[]) => codes.map((code) => ({ to: code, move: code }));
const config: Config = {
  ...defaultConfig,
  moves: {
    in_transit: to("arrived", "delayed", "issue", "delivered"),
    arrived: to("delivered", "issue", "in_transit"),
    delivered: [],
  },
  delay_reasons: [{ code: "weather", label: "Weather" }],
  issue_reasons: [{ code: "accident", label: "Accident" }],
};

test("the server's first move is the main button, the others keep its order", () => {
  const { main, others } = buttonsFor(config, "in_transit");
  expect(main?.to).toBe("arrived");
  expect(others.map((move) => move.to)).toEqual(["delayed", "issue", "delivered"]);
});

test("at the drop-off, the main button records the delivery", () => {
  const { main, others } = buttonsFor(config, "arrived");
  expect(main?.to).toBe("delivered");
  expect(others.map((move) => move.to)).toEqual(["issue", "in_transit"]);
});

test.each([
  ["in_transit", true],
  ["arrived", true],
  ["delivered", false],
  ["at_customs", false],
])("the server says whether a load that is %s may be delivered", (status, may) => {
  expect(mayDeliver(config, status)).toBe(may);
  // A delivery begun on it is then for Home to show, as on one taken away.
  expect(isLeftOver(config, { status, removedReason: null })).toBe(!may);
  expect(isLeftOver(config, { status, removedReason: "reassigned" })).toBe(true);
});

test.each(["delivered", "at_customs"])("a load that is %s has no buttons", (status) => {
  expect(buttonsFor(config, status)).toEqual({ main: null, others: [] });
});

test("only a delay and a problem need a reason, each of its own", () => {
  expect(reasonsFor(config, "delayed")).toEqual(config.delay_reasons);
  expect(reasonsFor(config, "issue")).toEqual(config.issue_reasons);
  expect(reasonsFor(config, "arrived")).toBeNull();
});

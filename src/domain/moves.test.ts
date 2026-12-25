import { defaultConfig, type Config } from "./config";
import { buttonsFor, reasonsFor } from "./moves";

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
  expect(others.map((move) => move.to)).toEqual(["delayed", "issue"]);
});

test("the delivery, which has no screen yet, leaves the main button's place empty", () => {
  const { main, others } = buttonsFor(config, "arrived");
  expect(main).toBeNull();
  expect(others.map((move) => move.to)).toEqual(["issue", "in_transit"]);
});

test.each(["delivered", "at_customs"])("a load that is %s has no buttons", (status) => {
  expect(buttonsFor(config, status)).toEqual({ main: null, others: [] });
});

test("only a delay and a problem need a reason, each of its own", () => {
  expect(reasonsFor(config, "delayed")).toEqual(config.delay_reasons);
  expect(reasonsFor(config, "issue")).toEqual(config.issue_reasons);
  expect(reasonsFor(config, "arrived")).toBeNull();
});

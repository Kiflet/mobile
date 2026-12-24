import am from "./am.json";
import en from "./en.json";

import { preferredLanguage } from ".";

type Words = { [key: string]: string | Words };

function flatten(words: Words, prefix = ""): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(words)) {
    if (typeof value === "string") flat.set(prefix + key, value);
    else for (const [k, v] of flatten(value, `${prefix}${key}.`)) flat.set(k, v);
  }
  return flat;
}

const placeholders = (s: string) => (s.match(/{{\s*[^}]+?\s*}}/g) ?? []).sort();

describe("the words in both languages", () => {
  const english = flatten(en);
  const amharic = flatten(am);

  test("have the same keys", () => {
    expect([...amharic.keys()].sort()).toEqual([...english.keys()].sort());
  });

  test("are never empty, and fill in the same values", () => {
    for (const [key, words] of english) {
      const other = amharic.get(key) ?? "";
      expect([key, words.trim() !== "", other.trim() !== ""]).toEqual([key, true, true]);
      expect([key, placeholders(other)]).toEqual([key, placeholders(words)]);
    }
  });

  test("are in their own language", () => {
    for (const [key, words] of amharic)
      expect([key, /\p{Script=Ethiopic}/u.test(words)]).toEqual([key, true]);
    for (const [key, words] of english)
      expect([key, /\p{Script=Ethiopic}/u.test(words)]).toEqual([key, false]);
  });
});

describe("the language to start in", () => {
  const phone = (...codes: (string | null)[]) =>
    codes.map((languageCode) => ({ languageCode }));

  test("is the phone's, when the app has it", () => {
    expect(preferredLanguage(phone("am"))).toBe("am");
    expect(preferredLanguage(phone("en", "am"))).toBe("en");
  });

  test("is the next of the phone's languages that the app has", () => {
    expect(preferredLanguage(phone("om", "am", "en"))).toBe("am");
  });

  test("is English otherwise", () => {
    expect(preferredLanguage(phone("fr", null))).toBe("en");
    expect(preferredLanguage([])).toBe("en");
  });
});

import { useColorScheme } from "react-native";

// The colours of the driver app in Kiflet/backend (static/driver/app.css):
// Desk is the light theme, Night the dark one. Kiflet/web will publish them
// as @kiflet/tokens; until then this copy is the app's. Change them there
// first.
const desk = {
  bg: "#f5f4f0",
  surface: "#ffffff",
  surface2: "#eeede8",
  border: "#e2e0d9",
  borderStrong: "#d6d3cb",
  text: "#1c1b18",
  muted: "#5f5b53",
  accent: "#1c1b18",
  onAccent: "#fafaf8",
  good: "#17663a",
  warn: "#b54708",
  bad: "#b42318",
  info: "#1e40af",
  focus: "#8a867d",
};

const night: typeof desk = {
  bg: "#131312",
  surface: "#1c1c1b",
  surface2: "#262625",
  border: "#2c2c2a",
  borderStrong: "#3a3a37",
  text: "#ededeb",
  muted: "#a3a29c",
  accent: "#ededeb",
  onAccent: "#131312",
  good: "#81c995",
  warn: "#f4b46a",
  bad: "#f28b82",
  info: "#8ab4f8",
  focus: "#8a8984",
};

// CSS's color-mix(in srgb, a <share>, b), which the stylesheet derives its
// soft backgrounds with.
export function mix(a: string, b: string, share: number): string {
  const channel = (hex: string, i: number) =>
    parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mixed = [0, 1, 2].map((i) =>
    Math.round(channel(a, i) * share + channel(b, i) * (1 - share))
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${mixed.join("")}`;
}

function derive(base: typeof desk) {
  return {
    ...base,
    goodBg: mix(base.good, base.surface, 0.1),
    warnBg: mix(base.warn, base.surface, 0.1),
    badBg: mix(base.bad, base.surface, 0.1),
    infoBg: mix(base.info, base.surface, 0.1),
  };
}

export type Colors = ReturnType<typeof derive>;

export const themes: Record<"desk" | "night", Colors> = {
  desk: derive(desk),
  night: derive(night),
};

// docs/design.md, section 14. Sizes are in sp: they follow Android's font
// size setting. The line height is a share of the size, larger for Ethiopic,
// whose letters are taller.
export const type = {
  reference: { fontFamily: "Geist Mono", fontSize: 34, fontWeight: "700" },
  title: { fontFamily: "Geist", fontSize: 24, fontWeight: "600" },
  heading: { fontFamily: "Geist", fontSize: 20, fontWeight: "600" },
  body: { fontFamily: "Geist", fontSize: 18, fontWeight: "400" },
  secondary: { fontFamily: "Geist", fontSize: 15, fontWeight: "400" },
  button: { fontFamily: "Geist", fontSize: 20, fontWeight: "600" },
} as const;

export type TypeRole = keyof typeof type;

export const lineHeight = { en: 1.4, am: 1.5 } as const;

// In dp. A tap target is never smaller than `target`, nor nearer to another
// than `gap`.
export const size = {
  grid: 4,
  gap: 8,
  padding: 16,
  target: 48,
  row: 56,
  mainButton: 64,
} as const;

// The theme the phone is set to. The driver's own choice (docs/design.md,
// section 11) comes with the settings.
export function useTheme(): Colors {
  return useColorScheme() === "dark" ? themes.night : themes.desk;
}

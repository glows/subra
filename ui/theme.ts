import { signal } from "nsh";
import type { AppTheme } from "./types";

export interface ThemePalette {
  // Surfaces
  sidebarBg: string;
  sidebarBorder: string;
  sidebarHover: string;
  sidebarActiveBg: string;
  sidebarActiveBorder: string;

  mainBg: string;
  providerListBg: string;
  cardBg: string;
  cardBorder: string;
  divider: string;
  inputBg: string;
  surfaceInset: string;
  cueCardBg: string;
  popupBg: string;
  popupBorder: string;
  feedbackBg: string;
  playerBg: string;
  playerBarBg: string;

  // Controls
  buttonBg: string;
  buttonHoverBg: string;
  buttonDisabledBg: string;
  switchOn: string;
  switchOff: string;
  switchThumb: string;

  // Accents
  amber: string;
  amberSoftBg: string;
  accentFg: string;
  blueLink: string;
  greenDot: string;
  greenIconBg: string;
  greenIconFg: string;
  redDanger: string;
  dotFilled: string;
  dotEmpty: string;

  // Text
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textSection: string;
  navText: string;
}

const CINEMA_PALETTE: ThemePalette = {
  // Surfaces
  sidebarBg: "#151412",
  sidebarBorder: "#262522",
  sidebarHover: "#201F1C",
  sidebarActiveBg: "#3B2D1A",
  sidebarActiveBorder: "#4C3A21",

  mainBg: "#1E201D",
  providerListBg: "#121311",
  cardBg: "#262825",
  cardBorder: "#323531",
  divider: "#323531",
  inputBg: "#1D1F1C",
  surfaceInset: "#161715",
  cueCardBg: "#1C1C1A",
  popupBg: "#222420",
  popupBorder: "#3A3D37",
  feedbackBg: "#1A1917",
  playerBg: "#141513",
  playerBarBg: "#161715",

  // Controls
  buttonBg: "#373A36",
  buttonHoverBg: "#434742",
  buttonDisabledBg: "#2E302D",
  switchOn: "#F0A33A",
  switchOff: "#4C4F4A",
  switchThumb: "#FFFFFF",

  // Accents
  amber: "#E89E38",
  amberSoftBg: "#46351D",
  accentFg: "#1B160C",
  blueLink: "#3B9EFF",
  greenDot: "#2ECC71",
  greenIconBg: "#1F3B27",
  greenIconFg: "#4ADE80",
  redDanger: "#EF4444",
  dotFilled: "#9FA39C",
  dotEmpty: "#444742",

  // Text
  textPrimary: "#ECEEEB",
  textSecondary: "#A6AAA3",
  textMuted: "#7E827B",
  textSection: "#72756F",
  navText: "#CFCFCA",
};

const LIQUID_GLASS_PALETTE: ThemePalette = {
  // Surfaces (Apple HIG macOS Liquid Glass Light: translucent sidebar + serene #F5F5F7 canvas + crisp white cards)
  sidebarBg: "rgba(246, 246, 248, 0.42)",
  sidebarBorder: "rgba(0, 0, 0, 0.07)",
  sidebarHover: "rgba(0, 0, 0, 0.04)",
  sidebarActiveBg: "rgba(0, 0, 0, 0.07)",
  sidebarActiveBorder: "rgba(0, 0, 0, 0.06)",

  mainBg: "#F5F5F7",
  providerListBg: "#EFEFF2",
  cardBg: "#FFFFFF",
  cardBorder: "rgba(0, 0, 0, 0.07)",
  divider: "rgba(0, 0, 0, 0.06)",
  inputBg: "#FFFFFF",
  surfaceInset: "rgba(0, 0, 0, 0.045)",
  cueCardBg: "#FFFFFF",
  popupBg: "rgba(255, 255, 255, 0.82)",
  popupBorder: "rgba(0, 0, 0, 0.09)",
  feedbackBg: "rgba(255, 255, 255, 0.52)",
  playerBg: "#F5F5F7",
  playerBarBg: "rgba(250, 250, 252, 0.86)",

  // Controls
  buttonBg: "rgba(0, 0, 0, 0.055)",
  buttonHoverBg: "rgba(0, 0, 0, 0.09)",
  buttonDisabledBg: "rgba(0, 0, 0, 0.03)",
  switchOn: "#D4861B",
  switchOff: "rgba(0, 0, 0, 0.16)",
  switchThumb: "#FFFFFF",

  // Accents (Brand-consistent refined Subra Amber)
  amber: "#C87A12",
  amberSoftBg: "rgba(212, 134, 27, 0.12)",
  accentFg: "#FFFFFF",
  blueLink: "#0066CC",
  greenDot: "#28A745",
  greenIconBg: "rgba(40, 167, 69, 0.11)",
  greenIconFg: "#1E8738",
  redDanger: "#D93025",
  dotFilled: "#1D1D1F",
  dotEmpty: "rgba(0, 0, 0, 0.14)",

  // Text (Apple SF neutral ink ramp)
  textPrimary: "#1D1D1F",
  textSecondary: "#515154",
  textMuted: "#86868B",
  textSection: "#86868B",
  navText: "#3A3A3C",
};

export const activeTheme = signal<AppTheme>("cinema");

export function setActiveTheme(next: AppTheme | string | undefined) {
  activeTheme.set(next === "liquid-glass" ? "liquid-glass" : "cinema");
}

export function isLiquidGlass(): boolean {
  return activeTheme() === "liquid-glass";
}

export function rootCanvasStyle(): Record<string, unknown> {
  if (!isLiquidGlass()) {
    return {
      backgroundColor: "#1E201D",
    };
  }
  // Transparent root lets macOS native `backdrop="sidebar"` shine strictly through the sidebar
  return {
    backgroundColor: "transparent",
  };
}

/**
 * Restrained Apple HIG Liquid Glass:
 * - Content cards stay crisp & legible (#FFFFFF + hairline border + whisper shadow).
 * - True native Liquid Glass (`glassEffect: "regular"`) is reserved for floating
 *   navigation, capsule bars, popovers, and HUD overlays.
 */
export function glassSurfaceStyle(
  variant: "sidebar" | "card" | "button" | "bar" | "popup" = "card",
): Record<string, unknown> {
  if (!isLiquidGlass()) {
    return { glassEffect: "none" as const };
  }
  switch (variant) {
    case "sidebar":
      return {
        glassEffect: "none" as const,
      };
    case "button":
      return {
        glassEffect: "none" as const,
        borderColor: "rgba(0, 0, 0, 0.08)",
        borderWidth: 1,
      };
    case "bar":
      return {
        glassEffect: "regular" as const,
        glassTintColor: null,
        backdropFilter: "blur(20px)",
      };
    case "popup":
      return {
        glassEffect: "regular" as const,
        glassTintColor: null,
        backdropFilter: "blur(22px)",
        boxShadow: "0 10px 30px rgba(0, 0, 0, 0.12)",
      };
    default:
      // Content cards: crisp gallery white, never muddy double-glass
      return {
        glassEffect: "none" as const,
        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
      };
  }
}

/**
 * Reactive theme palette proxy: every `palette.xxx` read inside JSX style
 * expressions automatically subscribes to `activeTheme()`.
 */
export const palette: ThemePalette = new Proxy({} as ThemePalette, {
  get(_target, prop: string) {
    const table =
      activeTheme() === "liquid-glass" ? LIQUID_GLASS_PALETTE : CINEMA_PALETTE;
    return table[prop as keyof ThemePalette];
  },
});

/**
 * Snaglist tokens for the phone app, the same as the web dashboard
 * (apps/web/src/app/globals.css): forest, sand and paper; Fraunces for
 * display, Hanken Grotesk for UI, Martian Mono for codes and numbers.
 * Sharp corners everywhere: there is no radius scale.
 */
export const color = {
  forest50: "#eef4f0",
  forest100: "#dce8e2",
  forest200: "#b9d1c6",
  forest300: "#8db1a3",
  forest400: "#5e8e7e",
  forest500: "#3b6f61",
  forest600: "#255d50",
  forest700: "#1a4f43",
  forest800: "#143e35",
  forest900: "#0f2e27",
  forest950: "#0a211c",
  sand50: "#fcfaf5",
  sand100: "#f8f3ea",
  sand200: "#f4eee2",
  sand300: "#e8dfcd",
  sand400: "#d6c7a8",
  sand500: "#bfa97f",
  sand600: "#9c8661",
  sand700: "#7a6849",
  paper: "#fffdf9",
  ink: "#10241f",
  ink2: "#4a5a54",
  ink3: "#5e6a64",
  onDark: "#ece4d3",
  onDark2: "#a7b8b0",
  onDark3: "#8fa39a",
  ok: "#1f7a4d",
  risk: "#b45309",
  breach: "#b3261e",
  amberBg: "#fbf4e1",
  amberEdge: "#e2cc8f",
  amberInk: "#5c4510",
  amberLine: "#c9a54a",
} as const;

export const font = {
  display: "Fraunces_400Regular",
  displayMedium: "Fraunces_500Medium",
  displayItalic: "Fraunces_400Regular_Italic",
  ui: "HankenGrotesk_400Regular",
  uiMedium: "HankenGrotesk_500Medium",
  uiSemibold: "HankenGrotesk_600SemiBold",
  uiBold: "HankenGrotesk_700Bold",
  uiBlack: "HankenGrotesk_800ExtraBold",
  mono: "MartianMono_400Regular",
  monoMedium: "MartianMono_500Medium",
} as const;

/** Hairline used on every surface (the web's paper-edge). */
export const hairline = { borderWidth: 1, borderColor: color.sand300 } as const;

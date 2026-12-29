// theme/index.ts — Anandhi Stores design tokens ("Trust blue", 2026-12-29)
// All screens must import from here. No hard-coded colours, spacing or sizes elsewhere.
//
// Colour roles
//   brand*    deep trust blue — headers, primary buttons, active tabs, links
//   success*  fresh green     — delivered, paid, in stock, confirmations
//   warning*  amber           — offers, placed/pending, low stock
//   danger*   red             — errors, cancel, delete, sold out
//   info*     sky blue        — water cans, recovery, neutral information
//   accent*   violet          — rare highlights (packed status, admin-only tags)
// Each role has: main (solid fill / icon), dark (text on the soft tint), soft (tint background), border.

export const Colors = {
  // ── Brand (trust blue) ────────────────────────────────────────────────────
  brand900:  '#0F2E5C',   // darkest: app bars, admin tab bar, status bar
  brand700:  '#1E4E9C',   // primary: buttons, active tab, links, key numbers
  brand500:  '#2F7DE1',   // brighter: focus rings, progress bars, selected chips
  brandSoft: '#E8F0FB',   // tint behind brand content
  brandLine: '#C9D9F2',   // border on brand tint

  // ── Success (fresh green) ─────────────────────────────────────────────────
  success:     '#2E9E5B',
  successDark: '#1B6B3F',
  successSoft: '#E6F5EC',
  successLine: '#BFE3CD',

  // ── Warning / offers (amber) ──────────────────────────────────────────────
  warning:     '#F2A93B',
  warningDark: '#8A5300',
  warningSoft: '#FFF4E0',
  warningLine: '#F8DCA8',

  // ── Danger (red) ──────────────────────────────────────────────────────────
  danger:     '#D93A3A',
  dangerDark: '#A12626',
  dangerSoft: '#FDECEC',
  dangerLine: '#F6C7C7',

  // ── Info / water (sky) ────────────────────────────────────────────────────
  info:     '#0284C7',
  infoDark: '#075985',
  infoSoft: '#E6F4FB',
  infoLine: '#BAE0F5',

  // ── Accent (violet, use sparingly) ────────────────────────────────────────
  accent:     '#6B5BD6',
  accentDark: '#4532A8',
  accentSoft: '#EFECFB',
  accentLine: '#D9D3F5',

  // ── Surfaces ──────────────────────────────────────────────────────────────
  bg:       '#F5F8FC',    // app background
  card:     '#FFFFFF',    // cards, sheets, inputs
  surface2: '#EEF2F8',    // pressed rows, subtle panels, skeletons
  white:    '#FFFFFF',    // text/icons on solid colour fills
  black:    '#000000',    // only for shadows and image scrims
  overlay:  'rgba(15, 46, 92, 0.45)', // modal backdrop

  // ── Text ──────────────────────────────────────────────────────────────────
  ink:      '#14213D',    // headings, body
  inkSoft:  '#5B6675',    // secondary text, captions
  inkMuted: '#8A94A3',    // placeholders, disabled
  onBrandSoft: 'rgba(255, 255, 255, 0.72)', // secondary text on brand900/brand700

  // ── Borders ───────────────────────────────────────────────────────────────
  line:     '#DCE3EE',
  lineStrong: '#C3CEDD',

  // ── Third-party brand colours (only for their own buttons) ────────────────
  whatsapp: '#25D366',

  // ── Legacy names (kept so older code keeps working; do not use in new code)
  green900: '#0F2E5C',    // → brand900
  green700: '#1E4E9C',    // → brand700
  green500: '#2E9E5B',    // → success
  amber:    '#F2A93B',    // → warning
  coral:    '#D93A3A',    // → danger
  red:      '#D93A3A',    // → danger
  redLight: '#FDECEC',    // → dangerSoft
  cream:    '#F5F8FC',    // → bg
} as const;

export const StatusColors: Record<string, string> = {
  placed:           Colors.warning,
  packed:           Colors.accent,
  out_for_delivery: Colors.brand500,
  delivered:        Colors.success,
  cancelled:        Colors.danger,
};

export const Spacing = {
  xxs: 2,
  xs:  4,
  sm:  8,
  md:  12,
  lg:  16,
  xl:  24,
  xxl: 32,
} as const;

export const Radius = {
  xs:     4,
  sm:     8,
  md:     12,
  button: 12,
  card:   16,
  sheet:  24,
  chip:   100,
} as const;

/** Minimum touch target (Android 48dp / iOS 44pt). Use for every tappable control. */
export const TouchTarget = 44;

// ── Typography ───────────────────────────────────────────────────────────────
// Rule of thumb: ExtraBold only for big numbers/prices and the screen title,
// Bold for card titles, SemiBold for labels/buttons, Medium for body text.
export const Fonts = {
  regular:  'Manrope_500Medium',
  medium:   'Manrope_600SemiBold',
  bold:     'Manrope_700Bold',
  heavy:    'Manrope_800ExtraBold',
} as const;

export const FontSize = {
  xxs:  11,   // tiny badges only (never body text)
  xs:   12,   // captions, timestamps
  sm:   14,   // secondary text, labels
  md:   16,   // body, buttons, inputs
  lg:   20,   // card / section titles
  xl:   26,   // screen titles
  xxl:  32,   // hero numbers (totals, KPIs)
} as const;

/** Ready-made text styles. Spread into StyleSheet entries: `title: { ...Type.title }`. */
export const Type = {
  display: { fontFamily: Fonts.heavy,   fontSize: FontSize.xxl, lineHeight: 38, color: Colors.ink },
  title:   { fontFamily: Fonts.heavy,   fontSize: FontSize.xl,  lineHeight: 32, color: Colors.ink },
  heading: { fontFamily: Fonts.bold,    fontSize: FontSize.lg,  lineHeight: 26, color: Colors.ink },
  label:   { fontFamily: Fonts.medium,  fontSize: FontSize.sm,  lineHeight: 20, color: Colors.ink },
  body:    { fontFamily: Fonts.regular, fontSize: FontSize.md,  lineHeight: 22, color: Colors.ink },
  bodySm:  { fontFamily: Fonts.regular, fontSize: FontSize.sm,  lineHeight: 20, color: Colors.inkSoft },
  caption: { fontFamily: Fonts.regular, fontSize: FontSize.xs,  lineHeight: 16, color: Colors.inkSoft },
  badge:   { fontFamily: Fonts.bold,    fontSize: FontSize.xxs, lineHeight: 14, letterSpacing: 0.3 },
  price:   { fontFamily: Fonts.heavy,   fontSize: FontSize.md,  lineHeight: 22, color: Colors.ink },
} as const;

export const FontWeight = {
  body:    '500' as const,
  label:   '600' as const,
  heading: '800' as const,
};

/** Motion: one set of timings for the whole app. */
export const Motion = {
  fast:   150,   // press feedback, small fades
  normal: 250,   // sheets, banners, list items appearing
  slow:   400,   // page-level transitions
  spring: { damping: 18, stiffness: 220 }, // withSpring config
  pressScale: 0.97,
} as const;

/** Shadow preset for cards */
export const Shadow = {
  card: {
    shadowColor: '#0F2E5C',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  elevated: {
    shadowColor: '#0F2E5C',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
  },
} as const;

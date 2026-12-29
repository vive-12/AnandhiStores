# Theme & Tokens Guide — Anandhi Stores ("Trust blue", 2026-12-29)

All values live in [`mobile/theme/index.ts`](../../mobile/theme/index.ts). **Screens never hard-code colours, font names or font sizes** — import tokens from the theme.

The brand changed from forest green to **trust blue** on 2026-12-29 (owner decision). Blue reads as safe, reliable and pure — a good fit for drinking-water delivery — and stands apart from the orange, red, yellow and purple used by large delivery apps. Fresh green stays as the success colour (groceries, delivered, paid) and amber as the offers colour.

---

## 1. Colour roles (`Colors`)

Every role has a **main** colour (solid fills, icons), a **dark** shade (text on the tint), a **soft** tint (backgrounds) and a **line** (borders on the tint).

| Role | Main | Dark | Soft | Line | Use for |
|---|---|---|---|---|---|
| Brand (trust blue) | `brand700` `#1E4E9C` · `brand500` `#2F7DE1` | `brand900` `#0F2E5C` | `brandSoft` `#E8F0FB` | `brandLine` `#C9D9F2` | Headers, primary buttons, active tabs, links, key numbers |
| Success (green) | `success` `#2E9E5B` | `successDark` `#1B6B3F` | `successSoft` `#E6F5EC` | `successLine` `#BFE3CD` | Delivered, paid, in stock, online, confirmations |
| Warning / offers (amber) | `warning` `#F2A93B` | `warningDark` `#8A5300` | `warningSoft` `#FFF4E0` | `warningLine` `#F8DCA8` | Deals, placed/pending, low stock |
| Danger (red) | `danger` `#D93A3A` | `dangerDark` `#A12626` | `dangerSoft` `#FDECEC` | `dangerLine` `#F6C7C7` | Errors, cancel, delete, sold out, offline |
| Info / water (sky) | `info` `#0284C7` | `infoDark` `#075985` | `infoSoft` `#E6F4FB` | `infoLine` `#BAE0F5` | Water cans, recovery runs, neutral information |
| Accent (violet) | `accent` `#6B5BD6` | `accentDark` `#4532A8` | `accentSoft` `#EFECFB` | — | Packed status, rare admin tags (use sparingly) |

**Surfaces and text**

| Token | Value | Use |
|---|---|---|
| `bg` | `#F5F8FC` | App background |
| `card` | `#FFFFFF` | Cards, sheets, inputs |
| `surface2` | `#EEF2F8` | Pressed rows, subtle panels, skeletons |
| `white` / `black` | — | Text/icons on solid fills; shadows and image scrims only |
| `overlay` | `rgba(15,46,92,0.45)` | Modal backdrop |
| `ink` | `#14213D` | Headings and body text |
| `inkSoft` | `#5B6675` | Secondary text, captions |
| `inkMuted` | `#8A94A3` | Placeholders, disabled |
| `onBrandSoft` | white 72% | Secondary text on blue bars |
| `line` / `lineStrong` | `#DCE3EE` / `#C3CEDD` | Dividers, input borders |
| `whatsapp` | `#25D366` | WhatsApp buttons only |

**Legacy names** (`green900`, `green700`, `green500`, `amber`, `coral`, `red`, `redLight`, `cream`) still exist and point at the new colours so old code keeps working. Do not use them in new code.

**Contrast:** white text is fine on `brand700`, `brand900`, `success`, `danger`, `info`. On `warning` (amber) use `warningDark` or `ink` text, not white.

## 2. Order status colours (`StatusColors`)

| Status | Token |
|---|---|
| placed | `warning` |
| packed | `accent` |
| out_for_delivery | `brand500` |
| delivered | `success` |
| cancelled | `danger` |

`StatusPill` draws a 10% tint of the colour with a dot and label.

## 3. Typography (`Fonts`, `FontSize`, `Type`)

Font: **Manrope** (loaded in `app/_layout.tsx`).

| Token | Font | When |
|---|---|---|
| `Fonts.heavy` | Manrope ExtraBold | Screen titles, prices/totals, big KPI numbers — nothing else |
| `Fonts.bold` | Manrope Bold | Card and section titles, button labels |
| `Fonts.medium` | Manrope SemiBold | Labels, chips, tab labels |
| `Fonts.regular` | Manrope Medium | Body and secondary text |

Sizes: `xxs 11` (tiny badges only) · `xs 12` captions · `sm 14` secondary · `md 16` body/buttons · `lg 20` card titles · `xl 26` screen titles · `xxl 32` hero numbers. **Never below 11.**

`Type.display/title/heading/label/body/bodySm/caption/badge/price` are ready-made text styles — spread them into a style: `title: { ...Type.title }`.

## 4. Spacing (`Spacing`)

`xxs 2 · xs 4 · sm 8 · md 12 · lg 16 · xl 24 · xxl 32`. Screen side padding is `lg`; gap between cards is `md`; section gaps are `xl`.

## 5. Radius (`Radius`)

`xs 4` badges · `sm 8` inputs, ADD button · `md 12` · `button 12` · `card 16` · `sheet 24` bottom sheets and header curve · `chip 100` pills.

## 6. Touch targets (`TouchTarget`)

Every tappable control is at least **44** high (`minHeight: TouchTarget` or `hitSlop`). Agent primary actions are 52+.

## 7. Motion (`Motion`)

| Token | Value | Use |
|---|---|---|
| `fast` | 150 ms | Press feedback, small fades |
| `normal` | 250 ms | Sheets, banners, items appearing/disappearing |
| `slow` | 400 ms | Page-level transitions |
| `spring` | damping 18, stiffness 220 | `withSpring` everywhere |
| `pressScale` | 0.97 | Button/chip/card press shrink |

Rules: things enter with a short fade/slide and leave the same way (never just vanish); every button gives press feedback (scale + light haptic, built into `Button`, `Chip`, `Card`); no looping or decorative animation on working screens.

## 8. Shadows (`Shadow`)

`Shadow.card` for resting cards, `Shadow.elevated` for floating bars, sheets and popups. Shadows are tinted with `brand900`.

## 9. Icons

Use **Ionicons** from `@expo/vector-icons` for all UI icons (outline when idle, filled when active/selected). Do not use emojis as icons — they cannot change colour and look different on every phone.

## 10. Role look

| Role | Bars | Primary action | Notes |
|---|---|---|---|
| Customer | `card` tab bar, `brand900` header | `brand700` | Light, calm shopping; amber only for deals |
| Agent | `brand900` header | `brand700`, big buttons | `info` only for water/recovery; `success` for cash collected |
| Admin | `brand900` tab bar, white active icons | `brand700` | KPI numbers in `Fonts.heavy`; charts use brand/success/warning/info/accent |

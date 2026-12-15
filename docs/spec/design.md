# Design

The look is **style A, "Toy workshop"**: bright, chunky, playful, like toy buttons on a Christmas table. It is
colourful and elfy. It is not cyberpunk and not a hacker look. (One base scene, "Hacker lair", is a neon exception
the user asked for. The app chrome stays toy-like.)

The tokens live in `web/src/ui/theme.css` as CSS variables. The shared pieces are in `web/src/ui/`
(`ToyButton`, `Sheet`, `Icon`, the fullscreen and install helpers). Cards and pills are plain CSS classes
(`toy-card`, `toy-pill`).

## Layout rules

- **Phones first**, portrait and landscape. Laptops too.
- **The scene is the main part of the screen.** Controls are small, grouped in tabs, and cover the scene only
  when open. On phones the open panel takes at most about 40% of the screen and can collapse.
- The editor has no header bar. The nickname and save state float over the scene corner.
- **Touch targets** are at least 44 px.
- **Hover effects** (lift, brighten) apply only to fine pointers (`@media (hover: hover) and (pointer: fine)`).
- The wall is sized in one unit that scales with the screen, so the same layout works at 1280x720 and 1920x1080.
- Respect `prefers-reduced-motion` (tips, logo lights, Čert, confetti).
- No emoji in the UI. Icons are inline stroke SVGs.

## Fonts

- **Lilita One** for headings, big buttons and nicknames on the wall.
- **Nunito** 600, 700 and 800 for everything else.
- Both are self-hosted through `@fontsource`.

## Colours

| Use | Value |
|---|---|
| Text | navy `#17325C` (darker `#0B1D3A`), secondary `#4A5F80` and `#2C4A70` |
| Error | `#C42B34` |
| Red | `#D7322A`, shadow `#9E1F19` |
| Yellow | `#FFC531`, shadow `#C98F00` |
| Green | `#187A43` (shadow `#0F5A30`) and `#22A45D` (shadow `#13703D`) |
| Disabled | `#C9D3DE`, shadow `#A9B6C4` |
| Phone background | `#BFE6FB` with white dots (24 px grid). Fields `#EEF7FD`. Card shadow `#8CC8EA` |
| Wall background | `#1F5FC4` with faint white dots (28 px grid). Shadow `#123E85` |
| Medals | gold `#FFC531`, silver `#C9D6E3`, bronze `#E59A5C` |
| Scene palette | sky `#3A86E8` / `#6CB8F5`, moon `#FFE27A`, snow `#FFFFFF` / `#E6F6FF`, wood `#8A5A2B`, pine `#187A43` / `#2FA36B`, bulbs `#FF5A5A` `#FFE27A` `#5AE08F` |

The same scene palette is given to AI agents in the MCP instructions, so their pictures match.

## Shapes

- **Toy buttons:** solid fill, no border, radius 14 to 18 px, a hard bottom shadow (`0 4-6px 0` in a darker colour, no blur).
- **Chips and pills:** fully round.
- **Cards:** white, radius 18 to 22 px, `0 5px 0 #8CC8EA` (on the wall `#123E85`).
- **Motion:** a pulse ring for "Updated" and for the tips spotlight, a pop for the base scene name tag.

## Prototypes

`design/` holds the accepted prototypes (Design-canvas files, they do not open standalone) and a guide in
`design/README.md`. Live canvas: https://claude.ai/artifact/5zspTG6G16ehiKJQ1MxxWe

The prototypes are older than the app. They show the first layout, for example a zoom pill and a Layers tab, which
the app replaced (Layers menu, Gizmos tab, Whole button). Where they differ, the app wins. Use them for the mood,
spacing and copy.

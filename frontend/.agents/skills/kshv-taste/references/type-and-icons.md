# Type and icons

## Principles (any design system)

- **Use the system's typeface.** If there is none and the user didn't pick the house style, choose one deliberately and say why; never default to whatever the framework template shipped.
- **Headings tighter than body:** semibold, negative tracking, leading 1.05–1.15. Body leading about 1.45–1.5, not 1.625–1.75.
- **Weight never changes on interaction.** Hover, selected and current states change colour, not weight.
- **Numbers are `tabular-nums`.** Sentence case everywhere. `text-pretty` on paragraphs, `text-balance` on headlines.
- **Every icon on a control depicts its label** (decision tree below). One icon set, one style, at text size beside its label. Never in a tile, circle or bordered square.

Everything below marked **House style** applies only when the user chose it in step 0.

## House style: typeface

- **Allo** for everything on the tasteful side (`npm i allo-font`, then `import "allo-font"` once and `font-family: "Allo", var(--font-sans)`).
- No Inter, no Plus Jakarta, no default Geist on a product surface. Inter + Plus Jakarta is the 2024 generated look; Geist with `tracking-tight` is the 2026 Opus default. Both say "nobody chose this".
- No serif, no mono uppercase labels for UI chrome. Mono is for code and redline tags only. (An exploration with its own concept — an editorial newspaper, a book card — may use a serif; that's the concept choosing it, not a default.)

## Sizes and weights

| Role | Size | Weight | Tracking | Leading |
| --- | --- | --- | --- | --- |
| Hero headline | 31–60px | 600 | −0.03em | 1.05–1.1 |
| Card title | 15px | 600 | −0.01em | — |
| Control / row label | 13–14px | 500 | −0.01em | — |
| Body | 14–14.5px | 400 | 0 | 1.45–1.5 |
| Secondary line | 12.5–13px | 400, `--ink3` | 0 | 1.45 |
| Meta / axis | 11–11.5px | 400–500, `--ink4` | 0 | — |
| Big number | 30–44px | 600 | −0.03 to −0.035em | 1 |

- Leading 1.45 for body, not 1.625–1.75. Loose leading is the generated tell.
- **Weight never changes on interaction.** Hover, selected and current states change colour or lightness, never weight. Weight changes shift width and jitter the layout.
- Numbers: `tabular-nums` always.
- `text-pretty` on paragraphs, `text-balance` on headlines.
- Sentence case everywhere. No Title Case Headlines, no UPPERCASE TRACKED EYEBROWS.

## Icons

- House style library: **Nucleo `nucleo-ui-essential-fill-duo-18`** (free, 18px grid, duotone). Its second layer already has `fillOpacity 0.4`; don't fade it again.
- Lucide outlines are the slop side's icons. Use them only when you are drawing slop on purpose.
- Render duotone in a hue: `<span style={{ color: HUE.blue }}><IconEnvelopeFillDuo18 width={16} height={16} /></span>`.

### Every icon depicts its label

On every control, the icon must show the label's meaning and make it quicker to read. Never a decorative icon chosen because it looks nice.

Why: a taste icon that "makes no sense" was rejected; "icon should make sense it should add value to the label and make it easily readable not just a random icon there."

| Label | Right | Wrong |
| --- | --- | --- |
| With taste | eye (having an eye for it) | sparkle, star, wand |
| AI output / slop | sparkle | robot, brain-circuit |
| Email | envelope | bell |
| Push | notification (phone badge) | bell |
| Cold start | gauge | lightning bolt |
| Bugs caught | bug | shield-check |
| Time to first comment | stopwatch | clock |
| Reviewed | speech bubbles | git branch |

Decision:

```
Does the icon show what the label means, faster than reading?
├── Yes → keep it, 14–16px, coloured by its own hue
└── No
    ├── Is there an icon that does? → use that
    └── No → no icon. A label alone beats a wrong icon.
```

### Icons never sit in tiles

No icon in a coloured square, a bordered square, a circle, or a gradient tile. The icon sits beside its label at text size. Why: the icon→title→description card with a tile is the single most recognisable generated pattern (both 2024 and 2026 versions).

### Secondary labels become icons

For dense views, express secondary labels as icons with a note on hover (`Tooltip`), rather than a line of grey text under every item.

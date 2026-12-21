# Checkers Online

## Design direction

Use the Home and Create / Join Room screens as the visual reference for new UI.
Keep the game simple, high-contrast and retro, with crisp pixel art on black.
For the board, favor dark squares and distinct piece silhouettes that read clearly
on a phone. Avoid poker-chip markings.

Reuse the custom properties in `src/checkers-client/src/styles.css`.

| Token | Color | Use |
| --- | --- | --- |
| `--ink` | `#000000` | Backgrounds, button text and outlines |
| `--lavender` | `#e9dbff` | Text, icons and input borders |
| `--orchid` | `#b76bff` | Primary actions, focus and highlights |
| `--violet` | `#7928e8` | Hard, offset shadows |

- Use Press Start 2P for display headings, primary actions and room codes.
  Use Pixelify Sans for labels and supporting text.
- Keep corners square and borders solid. Leave decorative corner details out.
- Use crisp, scalable SVGs for the logo and icons, including the back arrow.
  Reuse `src/assets/checkers-online.svg` and its `#pieces` view within the client.
  Disable image dragging and selection of static UI text. Keep inputs selectable.

## Layout and interaction

- Design for phones first. Center the main content vertically and horizontally.
  Allow scrolling when the viewport is too short to fit it.
- Keep the logo, Create / Join tabs and submit button in place when switching modes.
  Reserve space for mode-specific fields and validation messages.
- Keep the room code as one native input with five visible boxes. Center each
  glyph optically on both axes, accounting for the font's uneven spacing.
  Check that typing the fifth character leaves the row in place.
- Keep logo movement subtle. The pieces move about one screen pixel at a time
  on a 16-second stepped loop without rotation or sway. Sparks fade slowly in
  discrete steps and alternate positions. Respect reduced-motion preferences.
- Keep Play still while idle. Preserve visible keyboard focus, press feedback
  and comfortable touch targets.

## Working in the client

Follow the existing structure where it fits. Keep screens under `src/views`,
shared controls under `src/components`, and CSS Modules beside their components.
Paths in this section are relative to `src/checkers-client`.

Run `npm run build` and `npm test` from the client directory. For layout changes,
check a small phone (320 × 568), a typical phone (390 × 844) and a wider screen.
When changing the room form, test both tabs, typing and pasting a full code.

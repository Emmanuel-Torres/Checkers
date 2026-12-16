# Checkers Online landing page

final result: passed

## Evidence

The comparison shows the approved first concept on the left and the idle home route on the right. The source was normalized from 852 × 1846 pixels to the 390 × 844 CSS pixel viewport. The browser capture is 390 × 844 pixels at 1× density. Both views exclude browser chrome.

- Source mockup at `~/.codex/generated_images/01a28043-a393-72a0-b794-0abf7d29ebaa/exec-38a18053-bb39-46bd-b24d-cc2a6eea4497.png`
- Local evidence folder at `~/.codex/visualizations/2026/12/16/01a28043-a393-72a0-b794-0abf7d29ebaa`
- First pass in `home-first-comparison.png`
- Final SVG capture in `home-vector.jpg` and comparison in `home-vector-comparison.png`

## Findings

- **P2 resolved — short windows.** At 1024 × 540 the initial layout needed 583 pixels, which pushed the links below the fold. Capping the logo width relative to the viewport height brought both links into view. The new capture in `home-shallow.jpg` shows the entire group centered.
- **P2 resolved — text weight and spacing.** The first invitation was about 40 pixels narrower than the mockup, and Play looked lighter. The updated tracking and heavier Play lettering bring both lines close to the reference width. In the final comparison the invitation stays on one line and the 268 × 64 Play link begins at y = 524, within a pixel of the design.
- **P3 — type details.** Live text uses Pixelify Sans 600 at 19.5 pixels with a 24.4 pixel line height and Press Start 2P 400 at 38 pixels with a single line height. Both fall back to monospace. The lowercase forms, antialiasing and button lettering differ slightly from the illustrated text. All words match. The logo uses the original pixel artwork, including the checker highlights, crown and wordmark.
- **Color and artwork.** Black, lavender, orchid and violet match the approved swatches. The solid button has a crisp offset shadow. The SVG traces the original pixel art in a 752 × 552 viewBox, simplifying stray edge pixels and shadows. The crown and the gap between pieces remain sharp in the enlarged detail in `logo-4x-crop.png`.

## Verification

- Checked centered content in the mobile capture, 320 × 568 portrait, 568 × 320 landscape, 1024 × 540 and 1280 × 800. All controls fit in these browser viewports.
- Verified visible keyboard focus, Enter on Play, the create and join room forms, and Back to home. Checked the external link destinations and new-tab attributes. No console errors or warnings appeared.
- Production build and both existing client tests passed.
- Verified the SVG at 390 × 844 and 1536 × 960. Checked the disabled image drag attribute, dragged across the artwork and invitation, and confirmed selection is disabled on the landing page. Play remains keyboard accessible.

## Limits

The checks used simulated viewports. Physical devices, external sites and a live multiplayer match were outside this landing page review.

## Implementation checklist

- [x] Match the chosen artwork and layout.
- [x] Resolve the short-window and text differences and compare again.
- [x] Preserve existing navigation and test the production build.

# Room setup

final result: passed

Compared the approved Join state in `~/.codex/generated_images/01a28043-a393-72a0-b794-0abf7d29ebaa/exec-a44c24f2-bd2c-4cb3-8041-0e62f3ae0635.png` (852 × 1846 normalized to 390 × 844) with the 1× browser capture at 390 × 844 CSS pixels. See `join-first-comparison.png`, `join-final-comparison.png`, `join-final.jpg` and `create-final.jpg` in the evidence folder above.

- Resolved P2. The shorter Create form moved the tabs down. The code field and invitation now share a grid cell, and the form reserves validation space. At 390 × 844 both modes place the tabs at y = 322.1 and submit at y = 620.3. At 320 × 568 both place tabs at y = 184.9 even with validation visible.
- The second pass increases the weight of the Press Start 2P heading and button. Pixelify Sans labels, five code boxes, the shared animated SVG and violet shadow are clear in the full comparison without magnification. The form sits slightly lower than the sketch to center it vertically. The existing back arrow is thinner. The example name is a placeholder.
- Two local sessions successfully created and joined a room. Checked lowercase paste, switching modes, empty validation, and the host start control. No console errors during verification. Build and both client tests passed. Physical keyboards on phones and gameplay were not tested.

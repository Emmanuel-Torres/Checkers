"""Regenerate the customized Pixelify Sans with Python, fonttools and brotli."""

from pathlib import Path
from shutil import copyfile

from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

client = Path(__file__).resolve().parents[1]
source = client / "node_modules/@fontsource/pixelify-sans"
font = TTFont(source / "files/pixelify-sans-latin-600-normal.woff2", recalcTimestamp=False)

# Close the upper loop and leave the lower right open. Accented forms reuse
# this outline. Keep the original advance width and kerning for all letters.
pen = TTGlyphPen(None)
for contour in (
    [(150, -11), (150, 75), (61, 75), (61, 374), (150, 374), (150, 461),
     (446, 461), (446, 374), (536, 374), (536, 176), (179, 176), (179, 94),
     (462, 94), (462, -11)],
    [(179, 273), (417, 273), (417, 356), (179, 356)],
):
    pen.moveTo(contour[0])
    for point in contour[1:]:
        pen.lineTo(point)
    pen.closePath()
font["glyf"]["e"] = pen.glyph()

for key, value in {1: "Checkers Pixel SemiBold", 3: "CheckersPixel-SemiBold",
                   4: "Checkers Pixel SemiBold", 6: "CheckersPixel-SemiBold",
                   16: "Checkers Pixel"}.items():
    font["name"].setName(value, key, 3, 1, 0x409)

font.save(client / "src/assets/checkers-pixel.woff2")
copyfile(source / "LICENSE", client / "public/checkers-pixel-license.txt")

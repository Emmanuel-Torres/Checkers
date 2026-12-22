"""Regenerate the checked-in display capitals with Python, fonttools and brotli."""

from pathlib import Path
from shutil import copyfile

from fontTools import subset
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

client = Path(__file__).resolve().parents[1]
source = client / "node_modules/@fontsource/press-start-2p"
font = TTFont(source / "files/press-start-2p-latin-400-normal.woff2", recalcTimestamp=False)
cmap = font.getBestCmap()
glyphs = font.getGlyphSet()
letters = "ÁÉÍÓÚÜÑ"

# The original accented capitals lose two of the seven rows of the base letter.
# Keep its full outline and advance. Place the font's own mark above the cap line.
for letter, base, mark in zip(letters, "AEIOUUN", "´´´´´¨˜"):
    name = cmap[ord(letter)]
    plain = cmap[ord(base)]
    accent = cmap[ord(mark)]
    pen = TTGlyphPen(glyphs)
    glyphs[plain].draw(pen)
    # Leave enough space for the display stroke and the hard 0.18em shadow.
    offset = font["glyf"][plain].yMax + 280 - font["glyf"][accent].yMin * 0.75
    glyphs[accent].draw(TransformPen(pen, (1, 0, 0, 0.75, 0, offset)))
    font["glyf"][name] = pen.glyph()
    font["hmtx"][name] = font["hmtx"][plain]

options = subset.Options()
options.hinting = False
subsetter = subset.Subsetter(options)
subsetter.populate(text=letters)
subsetter.subset(font)
font["name"].names.clear()
for key, value in {1: "Checkers Accents", 2: "Regular", 3: "CheckersAccents-Regular",
                   4: "Checkers Accents Regular", 6: "CheckersAccents-Regular"}.items():
    font["name"].setName(value, key, 3, 1, 0x409)

font.save(client / "src/assets/checkers-accents.woff2")
copyfile(source / "LICENSE", client / "public/checkers-accents-license.txt")

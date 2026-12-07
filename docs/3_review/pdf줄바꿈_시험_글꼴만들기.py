# 2026-12-07 KST. OTF(CFF) 글꼴을 TTF로 바꾸면서 글자마다 넓이가 0인 세로 선을 넣는다.
import sys
from fontTools.ttLib import TTFont, newTable
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
src, dst, lo_em, hi_em = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
f = TTFont(src); upm = f['head'].unitsPerEm; gs = f.getGlyphSet(); order = f.getGlyphOrder()
lo, hi = int(lo_em * upm), int(hi_em * upm)
glyf = newTable('glyf'); glyf.glyphs = {}; glyf.glyphOrder = order
for name in order:
    pen = TTGlyphPen(None)
    gs[name].draw(Cu2QuPen(pen, max_err=1.0, reverse_direction=True))
    if name != '.notdef':
        pen.moveTo((0, lo)); pen.lineTo((0, hi)); pen.lineTo((0, lo)); pen.closePath()
    glyf.glyphs[name] = pen.glyph()
f['glyf'] = glyf; f['loca'] = newTable('loca')
for t in ('CFF ', 'VORG'):
    if t in f: del f[t]
f['maxp'].tableVersion = 0x00010000
for a in ('maxZones','maxTwilightPoints','maxStorage','maxFunctionDefs','maxInstructionDefs','maxStackElements','maxSizeOfInstructions','maxComponentElements','maxComponentDepth'):
    setattr(f['maxp'], a, 0 if a != 'maxZones' else 1)
f['head'].glyphDataFormat = 0; f['post'].formatType = 3.0; f.sfntVersion = '\x00\x01\x00\x00'
# 줄 간격은 원래 값 그대로 두도록 hhea와 OS/2의 값을 고정함(글자 상자가 커져도 다시 셈하지 않게)
keep = (f['hhea'].ascent, f['hhea'].descent, f['OS/2'].usWinAscent, f['OS/2'].usWinDescent, f['head'].yMax, f['head'].yMin)
f.recalcBBoxes = True
f.save(dst)
g = TTFont(dst, recalcBBoxes=False)
g['hhea'].ascent, g['hhea'].descent, g['OS/2'].usWinAscent, g['OS/2'].usWinDescent = keep[:4]
g.save(dst)
print(dst, 'glyphs', len(order), 'upm', upm, 'lo', lo, 'hi', hi)

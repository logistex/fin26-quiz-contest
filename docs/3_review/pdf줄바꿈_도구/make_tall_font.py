# 2026-12-07 23:00 KST
"""글꼴(OTF나 TTF)을 TTF로 바꾸면서 글자마다 넓이가 0인 세로 선(lo_em~hi_em)을 넣는다.
docs/3_review/pdf줄바꿈_시험_글꼴만들기.py를 바탕으로, 합성 글자가 있는 TTF(Menlo)도 다루게 고쳤다.
실행: python make_tall_font.py 원본 결과.ttf -0.45 1.2"""
import sys
from fontTools.ttLib import TTFont, newTable
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
from fontTools.ttLib.tables.ttProgram import Program
from array import array

src, dst, lo_em, hi_em = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
# 방식: line(넓이 0인 세로 선. 맥의 엔진이 옅은 선으로 그림), points(위와 아래에 점 1개씩인 윤곽 2개),
#       header(윤곽은 그대로 두고 글자 머리의 상자 값만 고침. 윤곽이 없는 글자에는 점을 넣음)
mode = sys.argv[5] if len(sys.argv) > 5 else "line"
f = TTFont(src); upm = f['head'].unitsPerEm; gs = f.getGlyphSet(); order = f.getGlyphOrder()
is_cff = 'CFF ' in f
lo, hi = int(lo_em * upm), int(hi_em * upm)
glyphs = {}
for name in order:
    rec = DecomposingRecordingPen(gs); gs[name].draw(rec)
    pen = TTGlyphPen(None)
    rec.replay(Cu2QuPen(pen, max_err=1.0, reverse_direction=is_cff))
    empty = not rec.value
    if name != '.notdef':
        if mode == "line":
            pen.moveTo((0, lo)); pen.lineTo((0, hi)); pen.lineTo((0, lo)); pen.closePath()
    glyphs[name] = pen.glyph()
    if name != '.notdef' and mode != "line" and (mode == "points" or empty):
        # 점 1개짜리 윤곽 2개(위와 아래)를 직접 더함: 펜은 점 1개짜리 윤곽을 버림
        gl = glyphs[name]
        if gl.numberOfContours <= 0:
            gl.numberOfContours = 0; gl.coordinates = GlyphCoordinates([]); gl.flags = array('B'); gl.endPtsOfContours = []
            gl.program = Program(); gl.program.fromBytecode(b'')
        n = len(gl.coordinates)
        gl.coordinates = GlyphCoordinates(list(gl.coordinates) + [(0, lo), (0, hi)])
        gl.flags = array('B', list(gl.flags) + [1, 1]); gl.endPtsOfContours = list(gl.endPtsOfContours) + [n, n + 1]
        gl.numberOfContours += 2
keep = (f['hhea'].ascent, f['hhea'].descent, f['OS/2'].usWinAscent, f['OS/2'].usWinDescent)
glyf = newTable('glyf'); glyf.glyphs = glyphs; glyf.glyphOrder = order
f['glyf'] = glyf; f['loca'] = newTable('loca')
for t in ('CFF ', 'VORG', 'fpgm', 'prep', 'cvt ', 'hdmx', 'VDMX', 'LTSH', 'gasp'):
    if t in f: del f[t]
f['maxp'].tableVersion = 0x00010000
for a in ('maxZones','maxTwilightPoints','maxStorage','maxFunctionDefs','maxInstructionDefs','maxStackElements','maxSizeOfInstructions','maxComponentElements','maxComponentDepth'):
    setattr(f['maxp'], a, 0 if a != 'maxZones' else 1)
f['head'].glyphDataFormat = 0; f['post'].formatType = 3.0; f.sfntVersion = '\x00\x01\x00\x00'
f.save(dst)
# 줄 간격이 바뀌지 않도록 hhea와 OS/2의 값을 원래대로 되돌림
g = TTFont(dst, recalcBBoxes=False)
if mode == "header":
    for i, name in enumerate(g.getGlyphOrder()):
        gl = g['glyf'][name]
        if i != 0 and gl.numberOfContours > 0:
            gl.yMin, gl.yMax = min(gl.yMin, lo), max(gl.yMax, hi)
    g['head'].yMin, g['head'].yMax = min(g['head'].yMin, lo), max(g['head'].yMax, hi)
g['hhea'].ascent, g['hhea'].descent, g['OS/2'].usWinAscent, g['OS/2'].usWinDescent = keep
g.save(dst)
print(dst, 'glyphs', len(order), 'upm', upm, 'lo', lo, 'hi', hi)

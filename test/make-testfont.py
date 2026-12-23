# Makes test/fixtures/box-wght.woff2: a variable font of our own for the tests, every letter the same box. Run by hand:
#   python3 test/make-testfont.py   (needs fonttools and brotli)
# wght 100–900: the box's sides are 20–200 thousandths of the em, its advance 450–650.
import os, string
from fontTools.designspaceLib import AxisDescriptor, DesignSpaceDocument, SourceDescriptor
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.varLib import build

CHARS = string.ascii_letters + string.digits + ' '

def master(stem, adv):
    fb = FontBuilder(1000, isTTF=True)
    names = ['.notdef'] + [f'c{ord(c)}' for c in CHARS]
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({ord(c): f'c{ord(c)}' for c in CHARS})
    def box(high):
        p, right = TTGlyphPen(None), adv - 20
        for pts in ([(20, 0), (20, high), (right, high), (right, 0)], [(20 + stem, stem), (right - stem, stem), (right - stem, high - stem), (20 + stem, high - stem)]):
            p.moveTo(pts[0]); [p.lineTo(q) for q in pts[1:]]; p.closePath()
        return p.glyph()
    empty = TTGlyphPen(None).glyph()
    fb.setupGlyf({n: empty if n in ('.notdef', 'c32') else box(700 if chr(int(n[1:])) in string.ascii_uppercase + string.digits else 500) for n in names})
    fb.setupHorizontalMetrics({n: (adv, 0 if n in ('.notdef', 'c32') else 20) for n in names})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({'familyName': 'Box Test', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200)
    fb.setupPost()
    return fb.font

ds = DesignSpaceDocument()
ds.addAxis(AxisDescriptor(tag='wght', name='Weight', minimum=100, default=100, maximum=900))
for w, stem, adv in ((100, 20, 450), (900, 200, 650)):
    ds.addSource(SourceDescriptor(name=f'w{w}', font=master(stem, adv), location={'Weight': w}, familyName='Box Test', styleName=f'W{w}'))
vf, _, _ = build(ds)
vf.flavor = 'woff2'
out = os.path.join(os.path.dirname(__file__), 'fixtures', 'box-wght.woff2')
vf.save(out)
print(os.path.getsize(out), 'bytes')

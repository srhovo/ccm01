"""Make the self-hosted display subset. Requires fonttools + brotli.
Usage: python3 tools/round-font.py /path/to/Maiyuan.ttf
"""
from pathlib import Path
from hashlib import sha256
from fontTools import subset
from fontTools.ttLib import TTFont
import sys, re

base = Path(__file__).resolve().parent.parent
path = Path(sys.argv[1])
if sha256(path.read_bytes()).hexdigest() != '94ea78c51086b1ea58c1744784b2335dea2c5ef1c5193b80e02c7d46b8e0283f':
    raise ValueError('Expected KNMaiyuan Regular from toolbox')
font = TTFont(path, recalcTimestamp=False)
options = subset.Options()
options.hinting = False
options.layout_features = []
options.name_IDs = [0,1,2,3,4,5,6,8,9,11,13,14]
# Centre every numeral in the same cell so live balance changes never shift columns.
cmap = font.getBestCmap()
for n in '0123456789':
    key = cmap[ord(n)]
    width, bearing = font['hmtx'][key]
    delta = (550-width)//2
    glyph = font['glyf'][key]
    glyph.coordinates.translate((delta,0))
    font['hmtx'][key]=(550, bearing+delta)
family='CCM Round'
for rec in font['name'].names:
    values={1:family,2:'Regular',3:'CCM01 Round 2.0',4:family,6:'CCMRound'}
    if rec.nameID in values:
        rec.string=values[rec.nameID].encode(rec.getEncoding(),errors='replace')
font['name'].setName((base/'assets/OFL-Maiyuan.txt').read_text(),13,3,1,0x409)
import copy
def emit(part, codes):
    item=copy.deepcopy(font)
    job=subset.Subsetter(options=options)
    job.populate(unicodes=codes)
    job.subset(item)
    item.flavor='woff2'
    out=base/'assets'/part
    item.save(out)
    check=TTFont(out)
    assert set(codes)<=set(check.getBestCmap())
    assert 'OPEN FONT LICENSE' in check['name'].getDebugName(13).upper()
    print(part,len(codes),out.stat().st_size)
# Ship all UI text and digits inline. Use same-origin ranges only for additional CJK names/projects.
text='下雪俱乐部晴雪云霓暮樱绒雪铃兰小栗小澈嘟嘟星芒奶茶团子薄荷巧克力甜心暖暖桃桃米妮小可爱海棠蔷薇樱花明月喵兔子春日雪团甲乙丙丁'
for file in sorted((base/'src').iterdir()):
    if file.suffix in ('.js','.css','.html'):text+=file.read_text()
core={n for n in cmap if 32<=n<=255 or 0x2000<=n<=0x206f or 0x3000<=n<=0x303f or 0xff01<=n<=0xff5e or chr(n) in text}
emit('round.woff2',sorted(core))
css=[]
for i in range(8):
    first=0x3400+i*0xe00
    last=min(0x9fff,first+0xdff)
    group=sorted(c for c in cmap if first<=c<=last and c not in core)
    if not group: continue
    part=f'round-{i}.woff2'
    emit(part,group)
    ranges=[]
    low=high=group[0]
    for c in group[1:]+[0x110000]:
        if c>high+1:
            ranges.append(('U+%X'%low) if low==high else ('U+%X-%X'%(low,high)))
            low=c
        high=c
    css.append('@font-face{font-family:"CCM Names";src:url("assets/'+part+'") format("woff2");font-weight:400 900;font-display:swap;unicode-range:'+','.join(ranges)+'}')
(base/'src/names.css').write_text('\n'.join(css)+'\n')

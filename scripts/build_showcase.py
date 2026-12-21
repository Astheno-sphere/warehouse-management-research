"""Showcase plate v2 after whipster FAIL: robot hero, callouts, 3 proof rows."""
import pathlib
from PIL import Image, ImageDraw, ImageFont
ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 1600, 2000
BG, MAROON, GOLD, INK, MUT = (24,20,22), (46,21,28), (211,162,62), (242,237,230), (205,195,182)
def font(sz, bold=False):
    n = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/"+n, sz)
img = Image.new("RGB", (W,H), BG); d = ImageDraw.Draw(img)
d.rectangle([0,0,W,210], fill=MAROON); d.rectangle([0,210,W,218], fill=GOLD)
d.text((64,44), "WAREHOUSE INNOVATION", font=font(64,True), fill=INK)
d.text((64,128), "One spec. Engineering gate. Robots built by code.", font=font(34), fill=GOLD)
render = Image.open(ROOT/"examples/case-picker-30kg/render-showcase.png").convert("RGB")
render = render.crop((280,180,1180,855)).resize((1472,1104))
img.paste(render,(64,240)); d.rectangle([64,240,1536,1344], outline=GOLD, width=3)
# callouts: label, anchor plate coords, label xy; pill sized to text
for label,(ax,ay),(lx,ly) in [
    ("clamp + vacuum + fork plate",(661,620),(950,560)),
    ("twin-rail mast, 1.8 m lift",(545,769),(110,740)),
    ("lidar",(945,1045),(1090,1040)),
    ("safety scanner",(965,1205),(1090,1190)),
    ("differential drive wheel",(640,1215),(110,1190)),
]:
    tw = d.textlength(label, font=font(27,True))
    d.ellipse([ax-9,ay-9,ax+9,ay+9], fill=GOLD, outline=(0,0,0), width=2)
    edge = lx if lx>ax else lx+tw+24
    d.line([ax,ay,edge,ly+18], fill=GOLD, width=3)
    d.rounded_rectangle([lx-12,ly-8,lx+tw+12,ly+48], radius=10, fill=(20,16,18), outline=GOLD, width=2)
    d.text((lx,ly), label, font=font(27,True), fill=INK)
d.text((84,1285), "Generic 30 kg case-picker design study v2. Not vendor IP.", font=font(27,True), fill=INK)
rows=[
 ("FIRED: Rhino .3dm 36/36 · Blender render · CadQuery STEP 36/36",
  "Grasshopper, Onshape, SolidWorks, Ansys generated for their own seats"),
 ("Gate before geometry: clamp SF 3.26, vacuum SF 1.37",
  "30 kg case, 1.8 m lift, mast deflection 0.10 mm at full reach. Failing spec builds nothing"),
 ("36 parts, 6 subsystems, one spec file",
  "Change payload, reach or clamp force and every artefact rebuilds from the same truth"),
]
y=1420
for head,sub in rows:
    d.rectangle([64,y+8,78,y+92], fill=GOLD)
    d.text((100,y), head, font=font(36,True), fill=INK)
    d.text((100,y+50), sub, font=font(29), fill=MUT)
    y+=128
d.line([64,1790,1536,1790], fill=GOLD, width=2)
d.text((64,1820), "Library: 26 frontier systems · 24 problems · 21 tools, WMS to vision · 8 licence-recorded images", font=font(28), fill=MUT)
d.text((64,1870), "github.com/Astheno-sphere/warehouse-management-research", font=font(31,True), fill=GOLD)
out=ROOT/"examples/case-picker-30kg/showcase.png"; img.save(out); print(out,img.size)

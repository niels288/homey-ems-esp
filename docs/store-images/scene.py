"""Store images drawn from one scene in real millimetres, so every proportion follows from the measurements.

Coordinates: x right along the wall, y height above the floor, z out of the wall toward the viewer (all mm).
Projection: cabinet-style oblique, depth at a 2:1 slope (26.6 deg) foreshortened to 0.33 -- the same depth vector the
gateway symbol uses, (+50, -25) gateway units for its 85 mm. Sizes: EMS-ESP Gateway E32 V2 118 x 31 x 85 (powered by the service jack plus,
as BBQKees recommends for uptime, a 12 V adapter on the barrel jack), indoor unit
600 x 950 x 400 hanging 900 above the floor, shelf 420 x 18 x 200 with its top at 1000.

Run: python3 docs/store-images/scene.py docs/store-images/gateway.svgfrag <dir> -- writes app-image.svg and
driver-image.svg; copy them to assets/images/source.svg and drivers/ems-device/assets/images/source.svg and render
the PNG sizes the App Store asks for (app 250x175, 500x350, 1000x700; driver 75, 500, 1000 square) in a browser.
"""
import sys
K = 0.33 * 0.894, 0.33 * 0.447          # depth (z) to screen, per mm, before scale

class View:
    def __init__(self, s, xmin, ymax): self.s, self.xmin, self.ymax = s, xmin, ymax
    def p(self, x, y, z=0):
        return (self.s * (x - self.xmin) - K[0] * self.s * z, self.s * (self.ymax - y) + K[1] * self.s * z)
    def pts(self, *xyz): return " ".join(f"{a:.1f},{b:.1f}" for a, b in (self.p(*q) for q in xyz))
    def poly(self, *xyz, **attr): return f'<polygon points="{self.pts(*xyz)}" {attrs(attr)}/>'

def attrs(d): return " ".join(f'{k.replace("_", "-")}="{v}"' for k, v in d.items())

FRAG = open(sys.argv[1]).read()
GW = dict(x=700, w=118, h=31, d=85, z_front=185)  # gateway on the shelf, front face 15 mm behind the shelf's edge
UNIT = dict(x0=0, x1=600, y0=900, y1=1850, z=400)
PANEL = dict(x0=330, x1=590, y0=985, y1=1075)   # control panel on the unit's front
JACK = (568, 1030)                                # unit's 3.5 mm service jack
SHELF = dict(x0=640, x1=1060, y0=982, y1=1000, z=200)

def scene(v, white):
    o = []
    u, pn, sh = UNIT, PANEL, SHELF
    if not white:   # wall with a warm lamp from the upper right
        o.append('<rect width="100%" height="100%" fill="url(#wall)"/><rect width="100%" height="100%" fill="url(#lamp)"/>')
    # soft shadow of the unit on the wall; on white there is no wall to catch it
    if not white: o.append(v.poly((u["x0"] + 20, u["y0"] - 20, 0), (u["x1"] + 30, u["y0"] - 20, 0), (u["x1"] + 30, u["y1"], 0), (u["x0"] + 20, u["y1"], 0),
                    fill="#000", opacity=".10", filter="url(#blur)"))
    # pipes under the unit: two insulated water pipes (50 mm), refrigerant lines 16 and 10 mm, down out of the picture
    for x, dia, fill in ((390, 50, "insul"), (470, 50, "insul"), (535, 16, "copper"), (565, 10, "copper")):
        a, b = v.p(x - dia / 2, u["y0"], 200), v.p(x + dia / 2, 0, 200)
        o.append(f'<rect x="{a[0]:.1f}" y="{a[1]:.1f}" width="{b[0]-a[0]:.1f}" height="{b[1]-a[1]:.1f}" fill="url(#{fill})"/>')
    # unit: side (+x face) and front; the top is above the picture
    o.append(v.poly((u["x1"], u["y0"], u["z"]), (u["x1"], u["y0"], 0), (u["x1"], u["y1"], 0), (u["x1"], u["y1"], u["z"]), fill="url(#iSide)"))
    a, b = v.p(u["x0"], u["y1"], u["z"]), v.p(u["x1"], u["y0"], u["z"])
    o.append(f'<rect x="{a[0]:.1f}" y="{a[1]:.1f}" width="{b[0]-a[0]:.1f}" height="{b[1]-a[1]:.1f}" rx="{8*v.s:.1f}" fill="url(#iFront)" stroke="#c7ced6" stroke-width="1.5"/>')
    a, b = v.p(pn["x0"], pn["y1"], u["z"]), v.p(pn["x1"], pn["y0"], u["z"])
    o.append(f'<rect x="{a[0]:.1f}" y="{a[1]:.1f}" width="{b[0]-a[0]:.1f}" height="{b[1]-a[1]:.1f}" rx="{12*v.s:.1f}" fill="url(#panel)"/>')
    # display (72 x 40) with a simple temperature graphic, no text
    a, b = v.p(420, 1050, u["z"]), v.p(492, 1010, u["z"])
    o.append(f'<rect x="{a[0]:.1f}" y="{a[1]:.1f}" width="{b[0]-a[0]:.1f}" height="{b[1]-a[1]:.1f}" rx="{4*v.s:.1f}" fill="url(#lcd)"/>')
    for i, h in enumerate((10, 16, 22, 14, 19)):
        a, b = v.p(430 + i * 11, 1014 + h, u["z"]), v.p(436 + i * 11, 1014, u["z"])
        o.append(f'<rect x="{a[0]:.1f}" y="{a[1]:.1f}" width="{b[0]-a[0]:.1f}" height="{b[1]-a[1]:.1f}" fill="#2f4a22" opacity=".55"/>')
    def disc(x, y, r, **at):
        c = v.p(x, y, u["z"]); return f'<circle cx="{c[0]:.1f}" cy="{c[1]:.1f}" r="{r*v.s:.1f}" {attrs(at)}/>'
    o.append(disc(375, 1045, 7, fill="#0e1014", stroke="#4a515c", stroke_width="1.5"))
    o.append(disc(375, 1015, 7, fill="#0e1014", stroke="#4a515c", stroke_width="1.5"))
    o.append(disc(530, 1030, 19, fill="#0e1014", stroke="#4a515c", stroke_width="2"))   # rotary knob
    o.append(disc(530, 1030, 13, fill="#1c2026"))
    o.append(disc(*JACK, 4.5, fill="#060708", stroke="#59616c", stroke_width="1.2"))
    # shelf: brackets, then top and front
    for xb in (680, 1010):
        o.append(v.poly((xb + 20, sh["y0"], 0), (xb + 20, sh["y0"], 170), (xb + 20, 860, 0), fill="#6e4a2d"))
    o.append(v.poly((sh["x0"], sh["y1"], sh["z"]), (sh["x1"], sh["y1"], sh["z"]), (sh["x1"], sh["y1"], 0), (sh["x0"], sh["y1"], 0), fill="url(#shelfTop)"))
    a, b = v.p(sh["x0"], sh["y1"], sh["z"]), v.p(sh["x1"], sh["y0"], sh["z"])
    o.append(f'<rect x="{a[0]:.1f}" y="{a[1]:.1f}" width="{b[0]-a[0]:.1f}" height="{b[1]-a[1]:.1f}" fill="url(#wood)"/>')
    # gateway's contact shadow on the shelf top
    g = GW
    o.append(v.poly((g["x"] - 4, sh["y1"], g["z_front"] + 4), (g["x"] + g["w"] + 6, sh["y1"], g["z_front"] + 4),
                    (g["x"] + g["w"] + 6, sh["y1"], g["z_front"] - g["d"]), (g["x"] - 4, sh["y1"], g["z_front"] - g["d"]),
                    fill="#000", opacity=".22", filter="url(#soft)"))
    origin = v.p(g["x"], sh["y1"] + g["h"], g["z_front"])
    tf = f'translate({origin[0]:.1f} {origin[1]:.1f}) scale({v.s/2:.4f})'
    gu = lambda ux, uy: (origin[0] + ux * v.s / 2, origin[1] + uy * v.s / 2)
    # Draw order matters: gateway, then cables, then plugs. A plug sticks out ~15 mm in front of the gateway, so its
    # cable falls in front of the box (right at the shelf edge), never behind or through it.
    o.append(f'<use href="#gateway" transform="{tf}"/>')
    # cables: service cable sags between the unit's plug and the gateway's; network cable drops off the shelf
    plug_dir = (-K[0] * v.s, K[1] * v.s)                                      # per mm toward the viewer
    j = v.p(*JACK, u["z"])
    body_end = (j[0] + 20 * plug_dir[0], j[1] + 20 * plug_dir[1])
    relief_end = (j[0] + 34 * plug_dir[0], j[1] + 34 * plug_dir[1])
    sp, np_, pp = gu(144, 38.5), gu(46, 37.5), gu(162, 42.2)
    sag = v.p(640, 905, 300)
    cw = 4 * v.s
    o.append(f'<path d="M{relief_end[0]:.1f} {relief_end[1]:.1f}C{relief_end[0]-6:.1f} {relief_end[1]+90*v.s:.1f} {sag[0]-120*v.s:.1f} {sag[1]:.1f} {sag[0]:.1f} {sag[1]:.1f}'
             f'S{sp[0]+4:.1f} {sp[1]+90*v.s:.1f} {sp[0]:.1f} {sp[1]:.1f}" fill="none" stroke="#15171b" stroke-width="{cw:.1f}" stroke-linecap="round"/>')
    edge = (np_[0], v.p(0, sh["y1"], sh["z"])[1])    # shelf's front edge, straight below the plug
    o.append(f'<path d="M{np_[0]:.1f} {np_[1]:.1f}C{np_[0]-2:.1f} {np_[1]+14*v.s:.1f} {edge[0]:.1f} {edge[1]-8*v.s:.1f} {edge[0]:.1f} {edge[1]+4:.1f}'
             f'C{edge[0]:.1f} {edge[1]+120*v.s:.1f} {edge[0]+30*v.s:.1f} {edge[1]+220*v.s:.1f} {edge[0]+40*v.s:.1f} {v.p(0, 0)[1]:.1f}" fill="none" stroke="#3d7fd1" stroke-width="{6*v.s:.1f}" stroke-linecap="round"/>')
    # 12 V adapter cable: off the shelf edge and down out of the picture, toward a wall socket below
    pe = (pp[0], v.p(0, sh["y1"], sh["z"])[1])
    o.append(f'<path d="M{pp[0]:.1f} {pp[1]:.1f}C{pp[0]-1:.1f} {pp[1]+10*v.s:.1f} {pe[0]+2:.1f} {pe[1]-6*v.s:.1f} {pe[0]+2:.1f} {pe[1]+4:.1f}'
             f'C{pe[0]+4:.1f} {pe[1]+150*v.s:.1f} {pe[0]+40*v.s:.1f} {pe[1]+240*v.s:.1f} {pe[0]+60*v.s:.1f} {v.p(0, 0)[1]:.1f}" fill="none" stroke="#202328" stroke-width="{3.5*v.s:.1f}" stroke-linecap="round"/>')
    # unit-side plug: 8 mm body 20 mm long, then a 5 mm strain relief, light rim against the black panel
    o.append(f'<path d="M{j[0]:.1f} {j[1]:.1f}L{body_end[0]:.1f} {body_end[1]:.1f}L{relief_end[0]:.1f} {relief_end[1]:.1f}" stroke="#6b7380" stroke-width="{10*v.s:.1f}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
    o.append(f'<path d="M{j[0]:.1f} {j[1]:.1f}L{body_end[0]:.1f} {body_end[1]:.1f}" stroke="#1a1d22" stroke-width="{8*v.s:.1f}" stroke-linecap="round"/>')
    o.append(f'<path d="M{body_end[0]:.1f} {body_end[1]:.1f}L{relief_end[0]:.1f} {relief_end[1]:.1f}" stroke="#15171b" stroke-width="{5*v.s:.1f}" stroke-linecap="round"/>')
    o.append(f'<circle cx="{relief_end[0]:.1f}" cy="{relief_end[1]:.1f}" r="{2.5*v.s:.1f}" fill="#2a2f36"/>')
    o.append(f'<use href="#gwNetworkPlug" transform="{tf}"/><use href="#gwServicePlug" transform="{tf}"/><use href="#gwPowerPlug" transform="{tf}"/>')
    led = gu(28, 36)
    o.append(f'<circle cx="{led[0]:.1f}" cy="{led[1]:.1f}" r="{4*v.s:.1f}" fill="#22c55e" opacity=".3" filter="url(#soft)"/>')
    return "\n  ".join(o)

DEFS = '''
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ead9c4"/><stop offset="1" stop-color="#d9c3a8"/></linearGradient>
    <radialGradient id="lamp" cx=".8" cy="0" r=".9"><stop offset="0" stop-color="#fff4da" stop-opacity=".8"/><stop offset="1" stop-color="#fff4da" stop-opacity="0"/></radialGradient>
    <linearGradient id="iFront" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e6e9ee"/></linearGradient>
    <linearGradient id="iSide" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cbd1d8"/><stop offset="1" stop-color="#b3bcc6"/></linearGradient>
    <linearGradient id="panel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3038"/><stop offset="1" stop-color="#15181d"/></linearGradient>
    <linearGradient id="lcd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe0a0"/><stop offset="1" stop-color="#93b878"/></linearGradient>
    <linearGradient id="copper" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a9642f"/><stop offset=".5" stop-color="#e3a46e"/><stop offset="1" stop-color="#9c5a28"/></linearGradient>
    <linearGradient id="insul" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3b4048"/><stop offset=".5" stop-color="#5b616a"/><stop offset="1" stop-color="#33373e"/></linearGradient>
    <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8925e"/><stop offset="1" stop-color="#8d5f37"/></linearGradient>
    <linearGradient id="shelfTop" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ddb07f"/><stop offset="1" stop-color="#c99866"/></linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>
    <filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>'''

def svg(w, h, v, white, title, desc):
    fade = f'<rect y="{h*0.72:.0f}" width="{w}" height="{h*0.28:.0f}" fill="url(#fade)"/>' if white else ""
    bg = f'<rect width="{w}" height="{h}" fill="#fff"/>' if white else ""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">
  <title>{title}</title>
  <!-- {desc} Generated by docs/store-images/scene.py from real dimensions; edit that, not this. -->
  <defs>{DEFS}
{FRAG}  </defs>
  {bg}
  {scene(v, white)}
  {fade}
</svg>
'''

if __name__ == "__main__":
    out = sys.argv[2]
    open(f"{out}/app-image.svg", "w").write(svg(1000, 700, View(1.8, 290, 1080), False,
        "EMS-ESP gateway on a shelf, wired to a heat pump's indoor unit",
        "The EMS-ESP gateway on a shelf, plugged into the service jack of a heat pump's indoor unit."))
    open(f"{out}/driver-image.svg", "w").write(svg(1000, 1000, View(1.8, 290, 1170), True,
        "EMS-ESP gateway connected to a heat pump's indoor unit",
        "What this driver talks to: a heat pump's indoor unit and the EMS-ESP gateway plugged into its service jack."))

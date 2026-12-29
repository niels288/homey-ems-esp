"""Draws the two store images as SVG: the app image (what the app is for) and the driver image (the gateway alone).

Run: python3 docs/store-images/draw.py -- writes both source.svg files; render.js turns them into the PNG sizes.
"""
import random
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
GATEWAY = (HERE / "gateway.svgfrag").read_text()
FONT = "font-family='Inter,Segoe UI,Helvetica,Arial,sans-serif' font-weight='700'"


def gradient(name, *stops):
    body = "".join(f'<stop offset="{at}" stop-color="{color}"/>' for at, color in stops)
    return f'<linearGradient id="{name}" x1="0" y1="0" x2="0" y2="1">{body}</linearGradient>'


def svg(title, width, height, defs, body):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'viewBox="0 0 {width} {height}" width="{width}" height="{height}">'
        f"<title>{title}</title><defs>{GATEWAY}{defs}</defs>{body}</svg>\n"
    )


def path(d, color, width, **more):
    extra = " ".join(f'{key.replace("_", "-")}="{value}"' for key, value in more.items())
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round" {extra}/>'


def outdoor_unit():
    x, y, w, h, cx, cy, r = 70, 372, 300, 190, 178, 475, 67
    blade = f"M{cx} {cy}C{cx-31} {cy-20} {cx-23} {cy-63} {cx+7} {cy-61}C{cx+23} {cy-47} {cx+16} {cy-18} {cx} {cy}Z"
    out = [
        f'<ellipse cx="{x+w/2:.0f}" cy="592" rx="{w/2-6:.0f}" ry="8" fill="#8fa6cc" opacity=".6" filter="url(#contact)"/>',
        f'<path d="M{x+40} {y+h}v34M{x+w-40} {y+h}v34" stroke="#3b4657" stroke-width="16"/>',
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="url(#unit)"/>',
        f'<circle cx="{cx}" cy="{cy}" r="{r+6}" fill="#c3ccd8"/><circle cx="{cx}" cy="{cy}" r="{r}" fill="#26313f"/>',
    ]
    out += [f'<path d="{blade}" fill="#8b99ab" transform="rotate({turn} {cx} {cy})"/>' for turn in (15, 135, 255)]
    out += [f'<circle cx="{cx}" cy="{cy}" r="{ring}" fill="none" stroke="#dfe5ec" stroke-width="2.5"/>' for ring in (27, 40, 53, 67)]
    out.append(f'<circle cx="{cx}" cy="{cy}" r="14" fill="#dfe5ec"/>')
    out += [f'<path d="M290 {y+34+18*i}h56" stroke="#aeb9c7" stroke-width="5" stroke-linecap="round"/>' for i in range(5)]
    # the feet stand in the snow, not on it
    out += [f'<path d="M{foot-30} 610C{foot-16} 583 {foot+16} 583 {foot+30} 610Z" fill="#f6f9fd"/>' for foot in (x + 40, x + w - 40)]
    # the snow wraps the corners and hangs over the front edge; the copy below it is its shaded underside
    snow = (
        "M64 382C58 352 84 346 118 346C170 346 190 337 230 337C280 337 290 345 322 345C356 345 382 354 376 382"
        "C373 396 360 396 350 388C340 380 326 378 314 384C302 390 288 390 276 384C262 377 244 377 230 384"
        "C216 391 202 391 188 384C174 377 158 377 146 384C134 391 122 391 110 384C100 378 92 380 86 388C80 396 66 393 64 382Z"
    )
    out.append(f'<path d="{snow}" fill="#a9bbd6" transform="translate(0 4)"/><path d="{snow}" fill="#fff"/>')
    return "".join(out)


def small_gateway():
    """The gateway at the scale of the indoor unit: cables from its ports to the unit's service jack and down to the wall socket."""
    return (
        '<rect x="700" y="484" width="66" height="6" rx="2" fill="#a8713f"/>'
        '<use xlink:href="#gateway" transform="translate(708 475) scale(.15)"/>'
        + path("M716.5 481C716.5 505 724 522 724 546", "#3b7ed0", 3)
        + path("M638 438C664 444 636 540 690 540C722 540 731 506 731 480", "#20242a", 3)
        + path("M735.5 480C736 505 737 520 737 546", "#20242a", 3)
        + '<rect x="712" y="540" width="37" height="22" rx="4" fill="#fff" stroke="#cfc4b2" stroke-width="1.5"/>'
        '<circle cx="724" cy="551" r="4" fill="#3b7ed0"/><circle cx="737" cy="551" r="4" fill="#20242a"/>'
    )


def lens():
    x, y, r = 838, 312, 138
    s = 0.86
    gx, gy = x - 143 * s, y - 14 * s

    def at(px, py):
        return gx + px * s, gy + py * s

    (nx, ny), (sx, sy), (px, py) = at(46, 43), at(144, 38.5), at(162, 42.2)
    cables = (
        path(f"M{nx:.1f} {ny:.1f}C{nx:.1f} {ny+50:.1f} {nx+8:.1f} {ny+90:.1f} {nx+12:.1f} {y+r+10}", "#3b7ed0", 9)
        + path(f"M{sx:.1f} {sy:.1f}C{sx-6:.1f} {sy+70:.1f} {sx-90:.1f} {sy+72:.1f} {x-r-10} {sy+58:.1f}", "#20242a", 7)
        + path(f"M{px:.1f} {py:.1f}C{px+4:.1f} {py+50:.1f} {px+16:.1f} {py+90:.1f} {px+18:.1f} {y+r+10}", "#20242a", 7)
    )
    return (
        f'<path d="M708 476L{x-124} {y+60}L{x+20} {y+136}L751 482Z" fill="#fff" opacity=".45"/>'
        f'<clipPath id="lens"><circle cx="{x}" cy="{y}" r="{r}"/></clipPath>'
        f'<circle cx="{x}" cy="{y+6}" r="{r+9}" fill="#5b3b1c" opacity=".28" filter="url(#soft)"/>'
        f'<circle cx="{x}" cy="{y}" r="{r+9}" fill="#fff"/>'
        f'<g clip-path="url(#lens)"><rect x="{x-r}" y="{y-r}" width="{2*r}" height="{2*r}" fill="url(#lensWall)"/>'
        f'<rect x="{x-r}" y="{gy+62*s:.1f}" width="{2*r}" height="15" fill="#a8713f"/>'
        f'<path d="M{x-r} {gy+62*s:.1f}V{gy+28*s:.1f}H{x+r}V{gy+62*s:.1f}Z" fill="#c99159"/>'
        f'<g transform="translate({gx:.1f} {gy:.1f}) scale({s})"><path d="M10 61H234L300 28V40L250 61Z" fill="#5b3b1c" opacity=".45" filter="url(#contact)"/><use xlink:href="#gateway"/></g>{cables}'
        f'<g transform="translate({gx:.1f} {gy:.1f}) scale({s})"><use xlink:href="#gwNetworkPlug"/><use xlink:href="#gwPowerPlug"/><use xlink:href="#gwServicePlug"/></g></g>'
    )


ICONS = {
    "snow": "".join(f'<path d="M0 0V-16M-5 -14L0 -9L5 -14" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" transform="rotate({turn})"/>' for turn in range(0, 360, 60)),
    "drop": '<path d="M0 -16C8 -5 12 0 12 6A12 12 0 0 1 -12 6C-12 0 -8 -5 0 -16Z" fill="#fff"/>',
    "bolt": '<path d="M4 -17L-11 3H-1L-4 17L11 -3H1Z" fill="#fff"/>',
}


def chip(x, y, width, icon, color, text):
    return (
        f'<rect x="{x}" y="{y+5}" width="{width}" height="68" rx="34" fill="#101a2c" opacity=".28" filter="url(#soft)"/>'
        f'<rect x="{x}" y="{y}" width="{width}" height="68" rx="34" fill="#fff"/>'
        f'<circle cx="{x+34}" cy="{y+34}" r="25" fill="{color}"/><g transform="translate({x+34} {y+34})">{ICONS[icon]}</g>'
        f'<text x="{x+70}" y="{y+48}" {FONT} font-size="40" fill="#1b2638">{text}</text>'
    )


def cat():
    return (
        '<ellipse cx="884" cy="595" rx="78" ry="5" fill="#8a5a2c" opacity=".4"/>'
        '<path d="M828 595C800 592 808 534 884 534C952 534 974 592 948 595Z" fill="#46505f"/>'
        + path("M946 585C930 592 906 592 884 588", "#3b4553", 14)
        + '<g transform="translate(0 5)"><path d="M822 560L818 532Q818 529 821 531L838 543Q848 539 858 543L873 531Q876 529 876 532L874 561Q873 589 848 589Q822 589 822 560Z" fill="#525d6e"/>'
        '<path d="M831 565q5 5 10 0M854 565q5 5 10 0" fill="none" stroke="#1f2733" stroke-width="2.5" stroke-linecap="round"/>'
        '<path d="M845 573h6l-3 4Z" fill="#e59a86"/></g>'
    )


def app_image():
    random.seed(7)
    spots = [(random.uniform(5, 425), random.uniform(5, 575)) for _ in range(62)]
    flakes = "".join(
        f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{random.uniform(1.8, 4.6):.1f}" fill="#fff" opacity="{random.uniform(.5, .95):.2f}"/>'
        for x, y in spots
        # half hidden behind the chip, the unit or the eaves, a flake looks like dirt on the edge
        if not (25 < x < 205 and 222 < y < 325 or 50 < x < 390 and 328 < y or x > 355 and y > 165)
    )
    defs = (
        gradient("sky", (0, "#16264f"), (0.55, "#46609c"), (1, "#e7a48c"))
        + gradient("room", (0, "#ffe9c4"), (1, "#ffd59c"))
        + gradient("lensWall", (0, "#fff3dc"), (1, "#ffe2b5"))
        + gradient("unit", (0, "#fbfcfe"), (1, "#d5dce6"))
        + '<linearGradient id="cooling" gradientUnits="userSpaceOnUse" x1="930" y1="0" x2="665" y2="0"><stop offset="0" stop-color="#e8602c"/><stop offset=".5" stop-color="#b877a0"/><stop offset="1" stop-color="#4a86d8"/></linearGradient>'
        + '<filter id="contact" x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>'
        + '<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8"/></filter>'
    )
    hills = '<path d="M0 478Q210 456 430 482V700H0Z" fill="#c3d0e8"/>'
    snow = '<path d="M0 588Q200 566 430 582V700H0Z" fill="#f6f9fd"/>'
    trees = "".join(
        f'<path d="M{x} {y-h}L{x+h*.32:.0f} {y}H{x-h*.32:.0f}Z" fill="#2c4468"/><path d="M{x} {y-h}L{x+h*.13:.0f} {y-h*.6:.0f}Q{x} {y-h*.68:.0f} {x-h*.13:.0f} {y-h*.6:.0f}Z" fill="#eef3fa"/>'
        for x, y, h in ((36, 500, 130), (92, 492, 90), (392, 500, 120))
    )
    house = (
        '<path d="M452 222L1000 34V590H452Z" fill="url(#room)"/>'
        '<rect x="430" y="590" width="570" height="110" fill="#8d6b52"/>'
        '<rect x="452" y="590" width="548" height="12" fill="#c98d55"/>'
        '<rect x="430" y="200" width="24" height="500" fill="#7c5a45"/>'
        '<path d="M384 246L1000 34V-4L372 210Z" fill="#6b4636"/>'
        '<path d="M392 182L1000 -28V2L392 212C380 217 370 214 367 204C364 193 376 187 392 182Z" fill="#fff"/>'
    )
    # one closed circuit: supply down and along the bottom, round the bend, back along the top to the return
    heating = (
        path("M665 632H935A20 20 0 0 1 935 672", "url(#cooling)", 12)
        + path("M600 480V657Q600 672 615 672H935", "#e8602c", 12)
        + path("M650 480V617Q650 632 665 632", "#4a86d8", 12)
    )
    warmth = "".join(path(f"M{x} 578q-9 -11 0 -22t0 -22", "#f0702f", 5, opacity=".55") for x in (575, 780))
    sleeve = '<rect x="430" y="510" width="24" height="42" fill="#513a2d"/>'
    refrigerant = sleeve + path("M366 520H508Q520 520 520 508V480", "#b5653a", 10) + path("M366 542H532Q546 542 546 528V480", "#d08a55", 8)
    indoor = (
        '<g transform="translate(0 20)">'
        '<rect x="496" y="266" width="176" height="212" rx="12" fill="#9b6a3a" opacity=".3" filter="url(#soft)"/>'
        '<rect x="492" y="254" width="176" height="212" rx="12" fill="url(#unit)" stroke="#c5ceda" stroke-width="1.5"/>'
        '<rect x="510" y="396" width="140" height="44" rx="8" fill="#222b38"/>'
        '<rect x="520" y="404" width="52" height="28" rx="4" fill="#a9d98a"/>'
        '<path d="M528 426V420M537 426V415M546 426V410M555 426V417M564 426V412" stroke="#3c6030" stroke-width="4.5"/>'
        '<circle cx="606" cy="418" r="13" fill="#0f141b" stroke="#566274" stroke-width="2"/>'
        '<circle cx="638" cy="418" r="4" fill="#05070a" stroke="#566274" stroke-width="1.5"/>'
        '</g>'
    )
    body = (
        '<rect width="1000" height="700" fill="url(#sky)"/>'
        + hills + trees + snow + flakes + house + heating + warmth + refrigerant + indoor + outdoor_unit()
        + cat() + lens() + small_gateway()
        + chip(40, 240, 150, "snow", "#3f7fd6", "−3°")
        + chip(498, 176, 164, "bolt", "#18a35b", "4.2×")
        + chip(436, 618, 150, "drop", "#ee6a2c", "35°")
    )
    return svg("A heat pump in winter, read by the EMS-ESP gateway", 1000, 700, defs, body)


def driver_image():
    defs = '<filter id="soft" x="-20%" y="-100%" width="140%" height="300%"><feGaussianBlur stdDeviation="5"/></filter>'
    scale = 3.05
    body = (
        '<rect width="1000" height="1000" fill="#fff"/>'
        f'<g transform="translate({500-143*scale:.1f} {500-18*scale:.1f}) scale({scale})">'
        '<path d="M8 60H236L286 36V46L240 70H14Z" fill="#1b2638" opacity=".32" filter="url(#soft)" transform="translate(0 2)"/>'
        '<use xlink:href="#gateway"/></g>'
    )
    return svg("EMS-ESP gateway", 1000, 1000, defs, body)


if __name__ == "__main__":
    (ROOT / "assets/images/source.svg").write_text(app_image())
    (ROOT / "drivers/ems-device/assets/images/source.svg").write_text(driver_image())

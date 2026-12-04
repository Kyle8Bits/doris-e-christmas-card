"""Self-host and Vietnamese-subset the two story fonts.

Produces woff2 faces into public/fonts/ and prints the metric-override numbers
needed for the metric-matched fallback @font-face rules.

Also verifies that every codepoint of all nine Vietnamese messages survives the
subset. That check is the point of the script: a subset that silently drops one
combining mark would render the card with a missing diacritic on a stranger's
phone, and nothing else in the build would catch it.

Usage:

    pip install fonttools brotli
    mkdir fontsrc && cd fontsrc
    B=https://raw.githubusercontent.com/google/fonts/main/ofl
    curl -sfLO "$B/lora/Lora%5Bwght%5D.ttf"
    curl -sfLO "$B/bevietnampro/BeVietnamPro-Regular.ttf"
    cd ..
    python -I scripts/subset_fonts.py fontsrc public/fonts .

The sources are not committed; only the subset woff2 faces and the two OFL
licence texts are. Re-run this if the messages ever gain a character outside
Latin + Vietnamese, which the coverage check will tell you about.
"""

import pathlib
import subprocess
import sys

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SRC = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(sys.argv[2])
PROJECT = pathlib.Path(sys.argv[3])

# Google's own subset ranges: "latin" plus "vietnamese". latin-ext is deliberately
# skipped -- Vietnamese needs U+1EA0-1EF9, which the vietnamese range already
# covers, and latin-ext would add ~900 glyphs nobody in this card ever renders.
LATIN = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,"
    "U+0304,U+0308,U+0329,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,"
    "U+2212,U+2215,U+FEFF,U+FFFD"
)
VIETNAMESE = (
    "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,"
    "U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB"
)
UNICODES = LATIN + "," + VIETNAMESE

# Vietnamese shaping needs the mark-positioning features kept. pyftsubset's
# default feature set does include them, but stacked diacritics (ồ ể ữ ặ) are
# exactly what breaks when a feature is dropped, so they are named explicitly.
FEATURES = "ccmp,mark,mkmk,locl,kern,liga,rlig,calt"

FACES = [
    # (source file, variable-font weight or None, output name, css weight)
    ("Lora[wght].ttf", 400, "lora-400.woff2", 400),
    ("Lora[wght].ttf", 600, "lora-600.woff2", 600),
    ("BeVietnamPro-Regular.ttf", None, "bevietnampro-400.woff2", 400),
]


def messages() -> list[str]:
    """The nine canonical messages, read from the frozen fixture."""
    text = (PROJECT / "src/config/scenes.fixture.ts").read_text(encoding="utf-8")
    out = []
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("'") and line.endswith("',"):
            out.append(line[1:-2])
    return out


def subset(src: pathlib.Path, dest: pathlib.Path) -> None:
    subprocess.run(
        [
            sys.executable, "-m", "fontTools.subset", str(src),
            f"--unicodes={UNICODES}",
            f"--layout-features+={FEATURES}",
            "--flavor=woff2",
            "--desubroutinize",
            f"--output-file={dest}",
        ],
        check=True,
        capture_output=True,
    )


def metrics(path: pathlib.Path) -> dict:
    f = TTFont(path)
    upm = f["head"].unitsPerEm
    os2 = f["OS/2"]
    hhea = f["hhea"]
    x_height = getattr(os2, "sxHeight", 0) or round(upm * 0.5)
    return {
        "upm": upm,
        "ascent": hhea.ascender,
        "descent": abs(hhea.descender),
        "line_gap": hhea.lineGap,
        "x_height": x_height,
    }


def covered(path: pathlib.Path) -> set[int]:
    f = TTFont(path)
    return set(f.getBestCmap().keys())


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = OUT.parent / ".fonttmp"
    tmp.mkdir(exist_ok=True)

    produced = []
    for src_name, weight, out_name, _css in FACES:
        src = SRC / src_name
        if weight is not None:
            # Lora ships only as a variable font. Pin a static instance rather
            # than shipping the whole wght axis: two pinned faces are smaller
            # than one variable face here, and `font-weight: 400 600` on a
            # variable face would let a stray CSS weight render an unauthored
            # interpolation.
            font = TTFont(src)
            instancer.instantiateVariableFont(font, {"wght": weight}, inplace=True)
            staged = tmp / f"{out_name}.ttf"
            font.save(staged)
            src = staged
        dest = OUT / out_name
        subset(src, dest)
        produced.append((out_name, dest))

    msgs = messages()
    assert len(msgs) >= 9, f"expected the nine messages, found {len(msgs)}"
    needed = {ord(ch) for m in msgs for ch in m}

    print(f"{'face':28} {'KB':>7}")
    total = 0
    for name, dest in produced:
        kb = dest.stat().st_size / 1024
        total += kb
        print(f"{name:28} {kb:7.1f}")
    print(f"{'TOTAL':28} {total:7.1f}")

    print()
    print(f"checking {len(needed)} distinct codepoints from {len(msgs)} messages")
    ok = True
    for name, dest in produced:
        missing = sorted(needed - covered(dest))
        if missing:
            ok = False
            shown = ", ".join(f"U+{c:04X} ({chr(c)!r})" for c in missing)
            print(f"  FAIL {name}: missing {shown}")
        else:
            print(f"  ok   {name}")

    print()
    lora = metrics(OUT / "lora-400.woff2")
    georgia = pathlib.Path("C:/Windows/Fonts/georgia.ttf")
    if georgia.exists():
        g = metrics(georgia)
        size_adjust = (lora["x_height"] / lora["upm"]) / (g["x_height"] / g["upm"])
        print("Lora Fallback (local Georgia), metric overrides:")
        print(f"  size-adjust:       {size_adjust * 100:.2f}%")
        print(f"  ascent-override:   {lora['ascent'] / lora['upm'] / size_adjust * 100:.2f}%")
        print(f"  descent-override:  {lora['descent'] / lora['upm'] / size_adjust * 100:.2f}%")
        print(f"  line-gap-override: {lora['line_gap'] / lora['upm'] / size_adjust * 100:.2f}%")
    else:
        print("Georgia not found; cannot compute metric overrides")

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

"""Draws the Windows shell images and .exe icon from the iPad app's Sabot art.

Run from the repository root: python3 tools/windows-art.py
"""

from importlib import util
from pathlib import Path

from PIL import Image

spec = util.spec_from_file_location("ios_art", Path(__file__).with_name("ios-art.py"))
art = util.module_from_spec(spec)
spec.loader.exec_module(art)

LOGOS = Path("native/gdk/logos")


def main() -> None:
    LOGOS.mkdir(parents=True, exist_ok=True)
    icon = art.icon()
    for size in (100, 150, 44):
        icon.resize((size, size), Image.LANCZOS).save(LOGOS / f"Logo{size}x{size}.png", optimize=True)
    icon.save(LOGOS / "sabots-racing.ico", sizes=[(n, n) for n in (16, 32, 48, 64, 256)])
    splash = Image.new("RGB", (1920, 1080), art.ICON_BACKGROUND)
    splash.paste(art.icon(448), (736, 316))
    splash.save(LOGOS / "SplashScreenImage.png", optimize=True)


if __name__ == "__main__":
    main()

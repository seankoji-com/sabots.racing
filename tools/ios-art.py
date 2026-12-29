"""Draws the iPad app icon and launch image from the favicon's Sabot motif.

Run from the repository root: python3 tools/ios-art.py
Writes into ios/App/App/Assets.xcassets. Both images are opaque RGB, as App Store
Connect rejects icons with an alpha channel.
"""

from io import BytesIO
from pathlib import Path
from subprocess import check_output

from PIL import Image

ASSETS = Path("ios/App/App/Assets.xcassets")
ICON_BACKGROUND = (9, 36, 68)


def icon(size: int = 1024) -> Image.Image:
    """Render the shared vector with librsvg (rsvg-convert)."""
    data = check_output(["rsvg-convert", "-w", str(size), "public/sabots.svg"])
    return Image.open(BytesIO(data)).convert("RGB")


def splash(size: int = 2048) -> Image.Image:
    img = Image.new("RGB", (size, size), ICON_BACKGROUND)
    mark = icon(round(size / 5))
    img.paste(mark, ((size - mark.width) // 2,) * 2)
    return img


def main() -> None:
    icon().save("unity/Assets/Editor/SabotsRacing.png", optimize=True)
    icon().save(ASSETS / "AppIcon.appiconset" / "AppIcon-512@2x.png", optimize=True)
    splash().save(ASSETS / "Splash.imageset" / "splash-2048x2048.png", optimize=True)


if __name__ == "__main__":
    main()

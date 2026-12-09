"""Prepare deployment assets and stage only files served by the browser."""

from pathlib import Path
from shutil import copy2, copytree, rmtree


root = Path(__file__).resolve().parents[1]
site = root / ".cloudflare" / "site"

if site.exists():
    rmtree(site)
site.mkdir(parents=True)

for filename in ("index.html", "main.js", "fold.js", "style.css", "ui.js"):
    copy2(root / filename, site / filename)

copytree(root / "vendor", site / "vendor")
copytree(root / "bloom", site / "bloom")
assets = root / "assets"
site_assets = site / "assets"
site_assets.mkdir()
copy2(assets / "iPhone_Duo_Render.usdc", site_assets / "iPhone_Duo_Render.usdc")
copytree(assets / "textures", site_assets / "textures")
copytree(assets / "ui", site_assets / "ui")

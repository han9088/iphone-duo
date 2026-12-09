# Bloom · iPhone Duo

A foldable jewel-case music player concept, built on the [iPhone Duo fold preview](https://github.com/chuspeeism/iphone-duo).

## Features

- Only the cover half rotates; the rear-camera half stays fixed.
- Bloom uses image textures for the frosted shell and tray. The molded seams, connected fasteners and disc well follow the display as it folds, and the printed disc rotates on its own mesh.
- The cover rotates around the hinge and the inner display bends by updating its mesh. Bloom uses standard textured materials with the track list drawn into the inner display texture.
- The original themes retain their front-view projection, progressive blur and darkening during folding.
- Wallpaper, Launcher, and Custom modes. Custom opens the image picker directly and applies one image to both screens; the outer screen shows the image's right half.
- Drag to orbit, scroll to zoom, or use the play button and slider to fold the device.
- Responsive controls for desktop and mobile. Uploaded images stay in the current browser tab.

## Run locally

The application is static HTML, CSS, and JavaScript. No Node.js build step is required. Three.js is bundled locally.

The Apple reference assets are downloaded separately. Use Python 3.12 to prepare them:

```sh
git clone https://github.com/han9088/iphone-duo.git
cd iphone-duo
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-assets.txt
python scripts/prepare-assets.py
python -m http.server 8766 --bind 127.0.0.1
```

On Windows, activate the environment with `.venv\Scripts\activate`.

Open [http://127.0.0.1:8766/](http://127.0.0.1:8766/). Serve the directory over HTTP; opening `index.html` as a local file cannot load the model.

The preparation script downloads the original Star White USDZ and UI images from Apple, selects the model's Landscape pose, flattens its references, and rewrites texture paths for the browser. The resulting files stay in the ignored `assets/` directory. Asset URLs were verified on September 10, 2026.

## Screen controls

Select an album card to open **Bloom**, **After Rain**, **Window Seat**, or **Low Tide**. Press the music button or choose a track on the left screen to start an original instrumental. The player advances through the selected album. Click the active track's play/pause icon to pause or resume, and drag the progress slider to seek. **Compare** shows the folded and unfolded views at the same model scale. **Single view** returns to the interactive fold preview.

The **Artwork** menu replaces the outer cover or the inner artwork independently for the current visit. The inner image spans both pages and supplies the rotating disc print. Translucent plastic textures sit over the replacement art. Use **Restore album artwork** to return to the selected record's original images.

The bottom slider controls the fold from 0° to 180°. Its play button loops the fold animation independently of the player.

**Wallpaper** and **Launcher** use the original screen layouts. **Custom** selects an image. The inner screen contains the whole image and the outer screen crops to the right-hand portion. The recommended image size is 2670 × 1878.

## Source map

| File | Purpose |
| --- | --- |
| `index.html` | Screen-mode tabs and fold controls |
| `main.js` | Three.js scene, hinge rotation, and single or comparison views |
| `fold.js` | Flexible display mesh deformation and cached open and closed poses |
| `bloom/player.js` | Track state, replaceable artwork, and screen texture composition |
| `bloom/albums.js` | Album artwork and audio catalog |
| `bloom/albums/` | Album covers, screen artwork, disc prints and original MP3s |
| `bloom/*-plastic.webp` | Translucent case and tray textures for replacement artwork |
| `bloom/scene.js` | Disc and progress control meshes registered to the original screens |
| `bloom/interaction.js` | Pointer picking in the folded booklet's local coordinates |
| `ui.js` | Default screen layouts |
| `style.css` | Desktop and mobile layout |
| `package.json` | Cloudflare deploy and preview commands |
| `.python-version` | Python version for Cloudflare builds |
| `.github/workflows/cloudflare.yml` | Deploy `main` and branch previews from GitHub Actions |
| `scripts/prepare-assets.py` | Download and prepare the reference assets |
| `scripts/stage-site.py` | Stage only public site files for deployment |
| `vendor/three/` | Three.js runtime and required add-ons |

## Deploy

The site is deployed as static assets on Cloudflare Workers. The frontend needs no framework bundler; Python prepares the reference assets and stages only the files needed by the browser:

```sh
npm install
npm exec -- cf auth login
npm run build
npm run deploy
```

Run these commands with the Python 3.12 virtual environment from **Run locally** activated. The pinned [Cloudflare CLI](https://developers.cloudflare.com/cf/get-started/) supports Node.js 22.23+, 24.22+, or 26.12+. The build downloads and prepares the reference assets. The deployment creates or updates the `iphone-duo` Worker. Source files, local credentials, and the unused original USDZ package are not included in the staged site.

GitHub Actions deploys pushes to `main` to production and other branches as Worker previews. Add a repository Actions secret named `CLOUDFLARE_API_TOKEN` with permission to deploy Workers. The workflow builds the assets and uses the Cloudflare CLI; it does not require Wrangler or a Wrangler configuration file.

## License and sources

Original application code is released under the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for bundled libraries and reference assets.

Apple models and imagery are excluded from the repository and the MIT license. The preparation script links to their original sources; their use is subject to Apple's terms. This project is an independent animation study.

The [cover](bloom/cover.jpg), [inner spread](bloom/booklet.jpg), [disc print](bloom/disc.jpg), and translucent plastic overlays come from Han66's Bloom design reference. The screen textures contain the reference highlights and follow the model's fold. The track list and progress controls are drawn live, and the disc print rotates around the fixed hub.

The new album images are designed from photographs under the [Unsplash License](https://unsplash.com/license). The Bloom instrumentals are original demo tracks for this project.

- **After Rain** · Wet pavement photographed by [Taiga Miyamoto](https://unsplash.com/photos/rain-falls-on-a-wet-street-with-colorful-light-reflections-kxKU093iCQM).
- **Window Seat** · Afternoon light photographed by [Zach Camp](https://unsplash.com/photos/a-cup-of-coffee-sitting-on-top-of-a-wooden-table-wXyc8vQLPTo).
- **Low Tide** · The New Zealand shore photographed by [Tyler Lastovich](https://unsplash.com/photos/a-dark-blue-sky-over-the-ocean-at-night-Jvuvr8nd2lM).

- [Apple iPhone Duo](https://www.apple.com/iphone-duo/)
- [Apple HIG: Designing for iPhone Duo](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo)
- [Three.js](https://threejs.org/)

# iPhone Duo · Fold Preview

A browser-based study of foldable screen transitions, built with Three.js.

## Features

- Only the cover half rotates; the rear-camera half stays fixed.
- Screen content uses a fixed front-view projection during folding. The outer UI stays aligned with its hinge-side left edge.
- Blur and darkening follow the image coordinates, including the image edges. Maximum blur radius is 72 source pixels; darkening uses twice the transition strength, capped at black.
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

Choose **Wallpaper** or **Launcher** for the default screen layouts. Choose **Custom** to select an image. The inner screen contains the whole image; the outer screen crops to the right-hand portion and aligns that portion to its left edge. Recommended image size: 2670 × 1878.

The slider controls the fold from closed to open. The default view is fully open and paused. The outer screen turns off at full opening.

## Source map

| File | Purpose |
| --- | --- |
| `index.html` | Screen-mode tabs and fold controls |
| `main.js` | Three.js scene, fold deformation, projected UI, blur, and darkening |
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

- [Apple iPhone Duo](https://www.apple.com/iphone-duo/)
- [Apple HIG: Designing for iPhone Duo](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo)
- [Three.js](https://threejs.org/)

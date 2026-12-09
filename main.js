import * as THREE from 'three';
import { USDLoader } from 'three/addons/loaders/USDLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { prepareFlexibleScreen } from './fold.js';
import { loadDefaultUIs } from './ui.js';
import { bindArtworkPicker, loadBloom } from './bloom/player.js';
import { addBloomGeometry } from './bloom/scene.js';
import { bindBloomInteraction } from './bloom/interaction.js';
import { layout } from './bloom/inner-layout.js';

const viewport = document.querySelector('#viewport');
const slider = document.querySelector('#angle');
const play = document.querySelector('#play');
const compare = document.querySelector('#compare');
const resetView = document.querySelector('#reset-view');
const discControl = document.querySelector('#disc-control');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, .1, 250);
camera.position.set(0, 0, 40);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setClearColor(0xf6f6f3, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
viewport.appendChild(renderer.domElement);
const environment = new RoomEnvironment();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(environment, .04).texture;
environment.dispose();
pmrem.dispose();
scene.environmentIntensity = 1.35;
scene.add(new THREE.HemisphereLight(0xffffff, 0xb5baa8, 1.8));
const key = new THREE.DirectionalLight(0xfffcf5, 2.6);
key.position.set(-15, 25, 30);
scene.add(key);
const rim = new THREE.DirectionalLight(0xe8edf5, 2);
rim.position.set(15, 5, -15);
scene.add(rim);
const hingeDepth = .275454;
const innerDepth = .24948;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 21;
controls.maxDistance = 65;
controls.target.set(0, 0, hingeDepth);
controls.update();
controls.saveState();
const phone = new THREE.Group();
scene.add(phone);
const cover = new THREE.Group();
cover.position.z = hingeDepth;
phone.add(cover);
const foldScreens = [];
const bend = { value: 0 };
let bloomEnabled = true;
let angle = 180;
let foldPlaying = false;
let phase = 0;
let transition = null;
let ready = false;
const screens = {};
const uiReferenceEye = new THREE.Vector3(0, 0, 40);
const innerUIFrame = new THREE.Vector4(-7.89935, .34562 - 5.8974, 15.7987, 11.1035);
const outerUIFrame = new THREE.Vector4(.23396, .27173 - 5.8974, 7.73936, 11.2513)
  .multiplyScalar((uiReferenceEye.z - innerDepth) / (uiReferenceEye.z - .825538));
const anisotropy = renderer.capabilities.getMaxAnisotropy();
const [defaultUIs, bloom] = await Promise.all([loadDefaultUIs(), loadBloom(anisotropy, {
  inner: innerUIFrame.z / innerUIFrame.w,
  outer: outerUIFrame.z / outerUIFrame.w,
})]);
bindArtworkPicker(bloom);
const bloomProgress = { value: bloom.state.progress };
let discAlbumVersion = bloom.albumVersion;
let bloomGeometry;
let uiTheme = 'bloom';
const uiCanvas = document.createElement('canvas');
uiCanvas.width = 1600;
uiCanvas.height = 1125;
const uiTexture = new THREE.CanvasTexture(uiCanvas);
uiTexture.colorSpace = THREE.SRGBColorSpace;
uiTexture.anisotropy = anisotropy;
for (const kind of ['inner', 'outer']) {
  const defaultTextures = {};
  for (const [theme, canvases] of Object.entries(defaultUIs)) {
    const texture = new THREE.CanvasTexture(canvases[kind]);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = anisotropy;
    defaultTextures[theme] = texture;
  }
  const material = new THREE.MeshBasicMaterial({ map: defaultTextures.wallpaper, toneMapped: false });
  screens[kind] = {
    material, defaultTextures,
    bloomMaterial: new THREE.MeshBasicMaterial({ map: bloom.textures[kind], toneMapped: false }),
    frame: { value: (kind === 'inner' ? innerUIFrame : outerUIFrame).clone() },
    gradient: { value: new THREE.Vector2(kind === 'inner' ? .5 : 0, kind === 'inner' ? 0 : 1) },
    pixel: { value: new THREE.Vector2() },
  };
}
const uiInput = document.querySelector('#ui-upload');
uiInput.addEventListener('change', async () => {
  const file = uiInput.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    const c = uiCanvas.getContext('2d');
    c.fillStyle = '#101418';
    c.fillRect(0, 0, uiCanvas.width, uiCanvas.height);
    const scale = Math.min(uiCanvas.width / img.width, uiCanvas.height / img.height);
    const width = img.width * scale, height = img.height * scale;
    c.drawImage(img, (uiCanvas.width - width) / 2, (uiCanvas.height - height) / 2, width, height);
    uiTexture.needsUpdate = true;
    for (const [kind, screen] of Object.entries(screens)) {
      screen.material.map = uiTexture;
      screen.pixel.value.set(1 / uiCanvas.width, 1 / uiCanvas.height);
      screen.frame.value.copy(innerUIFrame);
      screen.gradient.value.set(.5, kind === 'inner' ? 0 : 1);
    }
    setTheme('custom');
    setFoldPlaying(false);
    transition = { from: angle, to: 180, elapsed: 0 };
  } catch {
    alert('Unable to read this image. Choose a PNG, JPG, or WebP file.');
  } finally {
    URL.revokeObjectURL(url);
    uiInput.value = '';
  }
});
function showDefaultUI() {
  for (const [kind, screen] of Object.entries(screens)) {
    const texture = screen.defaultTextures[uiTheme];
    screen.material.map = texture;
    screen.pixel.value.set(1 / texture.image.width, 1 / texture.image.height);
    screen.frame.value.copy(kind === 'inner' ? innerUIFrame : outerUIFrame);
    screen.gradient.value.set(kind === 'inner' ? .5 : 0, kind === 'inner' ? 0 : 1);
  }
}
function setTheme(theme) {
  uiTheme = theme;
  bloomEnabled = theme === 'bloom';
  bloomGeometry.group.visible = bloomEnabled;
  for (const screen of Object.values(screens)) {
    screen.mesh.material = bloomEnabled ? screen.bloomMaterial : screen.material;
  }
  document.querySelector('#artwork-picker').open = false;
  document.body.dataset.theme = theme;
  document.querySelectorAll('[data-ui-theme]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.uiTheme === uiTheme)));
  document.querySelector('#bloom-keyboard').hidden = !bloomEnabled;
  document.querySelector('#album-player').hidden = !bloomEnabled;
  if (!bloomEnabled && theme !== 'custom') showDefaultUI();
  if (!bloomEnabled) {
    bloom.pause();
    bloomGeometry.disc.reset();
    setComparison(false);
  }
  setAngle(angle);
  resize();
}
document.querySelectorAll('[data-ui-theme]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.uiTheme === 'custom') {
    uiInput.click();
    return;
  }
  setTheme(button.dataset.uiTheme);
}));

function setFoldPlaying(value) {
  foldPlaying = value;
  document.querySelector('#pause-icon').toggleAttribute('hidden', !value);
  document.querySelector('#play-icon').toggleAttribute('hidden', value);
  play.setAttribute('aria-label', value ? 'Pause animation' : 'Play animation');
}
function setAngle(value) {
  angle = value;
  slider.value = value;
  slider.style.setProperty('--progress', `${value / 1.8}%`);
  applyFold((180 - value) / 180 * Math.PI);
  screens.outer.material.color.setScalar(value >= 180 ? 0 : 1);
  const center = bloomEnabled ? 3.91 * (1 - Math.max(0, Math.cos(bend.value))) : 0;
  camera.position.x += center - controls.target.x;
  controls.target.x = center;
  syncDiscControl();
}
function applyFold(rotation) {
  if (rotation === bend.value) return;
  bend.value = rotation;
  cover.rotation.y = rotation;
  for (const foldScreen of foldScreens) foldScreen(rotation);
  bloomGeometry.setFold(rotation);
}
play.addEventListener('click', () => {
  transition = null;
  if (!foldPlaying) phase = 1.2 + Math.acos(2 * angle / 180 - 1) / Math.PI * 3.1;
  setFoldPlaying(!foldPlaying);
});
slider.addEventListener('input', () => {
  transition = null;
  setFoldPlaying(false);
  setAngle(Number(slider.value));
});
const closedCamera = new THREE.PerspectiveCamera(32, 1, .1, 250);
closedCamera.position.set(3.91, 0, 40);
const openCamera = new THREE.PerspectiveCamera(32, 1, .1, 250);
openCamera.position.z = 40;
let width = 0, height = 0;
let closedView, openView;
let comparing = false;

function setComparison(value) {
  const wasComparing = comparing;
  comparing = value;
  compare.setAttribute('aria-pressed', String(value));
  compare.textContent = value ? '退出对比' : '对比';
  if (ready) {
    compare.disabled = !bloomEnabled;
    play.disabled = slider.disabled = value;
    syncDiscControl();
  }
  controls.enabled = !value;
  if (value) {
    transition = null;
    setFoldPlaying(false);
    applyFold(0);
  } else if (wasComparing) {
    setAngle(angle);
  }
}
compare.addEventListener('click', () => setComparison(!comparing));
resetView.addEventListener('click', () => {
  transition = null;
  setFoldPlaying(false);
  setComparison(false);
  bloomGeometry.disc.reset();
  setAngle(180);

  // Clear any remaining drag inertia before restoring the saved camera.
  controls.enableDamping = false;
  controls.update();
  controls.reset();
  controls.enableDamping = true;
});

function syncDiscControl() {
  const { ejected } = bloomGeometry.disc;
  discControl.classList.toggle('is-ejected', ejected);
  const label = ejected ? '放回光盘' : '取出光盘';
  if (discControl.textContent !== label) discControl.textContent = label;
  discControl.toggleAttribute('disabled', !bloomEnabled || (!ejected && !comparing && angle <= 15));
}
function toggleDisc() {
  bloomGeometry.disc.toggle();
  syncDiscControl();
}
discControl.addEventListener('click', toggleDisc);
discControl.addEventListener('keydown', event => {
  const { disc } = bloomGeometry;
  if (!disc.ejected) return;
  const direction = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -15], ArrowDown: [0, 15] }[event.key];
  if (!direction) return;
  event.preventDefault();
  disc.rotate(...direction);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || !bloomEnabled || !bloomGeometry?.disc.ejected) return;
  toggleDisc();
});

function fitCamera(viewCamera, viewWidth, viewHeight, pixelsPerUnit) {
  viewCamera.aspect = viewWidth / viewHeight;
  viewCamera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(viewHeight / pixelsPerUnit / 2 / 40));
  viewCamera.updateProjectionMatrix();
}
function resize() {
  width = viewport.clientWidth;
  height = viewport.clientHeight;
  if (!width || !height) return;
  const { paddingTop, paddingBottom } = getComputedStyle(viewport);
  const frameTop = parseFloat(paddingTop);
  const frameHeight = Math.max(2, Math.round(height - frameTop - parseFloat(paddingBottom)));
  // Use denser displays without letting large windows dominate the render budget.
  renderer.setPixelRatio(Math.min(devicePixelRatio, 3, Math.sqrt(8_000_000 / (width * height))));
  renderer.setSize(width, height);
  fitCamera(camera, width, frameHeight, bloomEnabled
    ? Math.min(width / 18.25, frameHeight / 14.1, 46)
    : Math.min(width / 25, frameHeight / 17, 37));
  // Expand the framed view to the full canvas while keeping the original center and scale.
  camera.setViewOffset(width, frameHeight, 0, -frameTop, width, height);
  if (width < 680) {
    const split = Math.round(frameHeight * .49);
    closedView = { x: 0, y: frameTop, width, height: split };
    openView = { x: 0, y: frameTop + split, width, height: frameHeight - split };
  } else {
    const split = Math.round(width * .405);
    const left = Math.round(width * .037);
    closedView = { x: left, y: frameTop, width: split - left, height: frameHeight };
    openView = { x: split, y: frameTop, width: Math.round(width * .51), height: frameHeight };
  }
  const pairScale = Math.min(closedView.width / 9.8, openView.width / 17.2,
    closedView.height / 12.25, openView.height / 12.25, 45.3);
  fitCamera(closedCamera, closedView.width, closedView.height, pairScale);
  fitCamera(openCamera, openView.width, openView.height, pairScale);
}
new ResizeObserver(resize).observe(viewport);

bindBloomInteraction(renderer.domElement, bloom, {
  hingeDepth,
  innerDepth,
  innerFrame: innerUIFrame,
  referenceEye: uiReferenceEye,
  toggleDisc,
  getView() {
    if (!ready || !bloomEnabled) return null;
    const state = comparing
      ? { view: openView, camera: openCamera, bend: 0 }
      : { view: { x: 0, y: 0, width, height }, camera, bend: bend.value };
    return { ...state, disc: bloomGeometry.disc, discOccluders: [cover, screens.inner.mesh] };
  },
});

const seekAspect = innerUIFrame.z / (2 * innerUIFrame.w);
const seekColor = new THREE.Color(layout.seekLineColor);
const screenShader = `
uniform float foldAngle;
uniform vec2 uiPixel;
uniform vec4 uiFrame;
uniform vec2 uiGradient;
uniform vec3 uiReferenceEye;
varying vec3 vUIPosition;

#if defined(PLAYER_UI) && defined(INNER_UI)
  uniform float bloomProgress;
#endif

vec3 sampleScreen(vec2 uv, float lod, vec2 aa) {
  vec3 color = textureLod(map, clamp(uv, vec2(0.0), vec2(1.0)), lod).rgb;
  #if defined(PLAYER_UI) && defined(INNER_UI)
    // Sample the control with the artwork so it shares the projection and blur.
    vec2 point = vec2(uv.x * 2.0, (uv.y - ${1 - layout.seekY}) / ${seekAspect});
    vec2 footprint = max(aa, uiPixel * exp2(lod));
    float feather = 0.5 * max(footprint.x * 2.0, footprint.y / ${seekAspect});
    if (abs(point.y) <= ${layout.seekThumbRadius} + feather) {
      const float left = ${layout.seekLeft};
      const float right = ${layout.seekRight};
      float lineEnd = max(left - point.x, point.x - right);
      const float halfLine = ${layout.seekLineHeight / 2};
      float line = smoothstep(-feather, feather, point.y + halfLine)
        - smoothstep(-feather, feather, point.y - halfLine);
      float thumb = length(point - vec2(mix(left, right, bloomProgress), 0.0)) - ${layout.seekThumbRadius};
      color = mix(color, vec3(${seekColor.r}, ${seekColor.g}, ${seekColor.b}), line * (1.0 - smoothstep(-feather, feather, lineEnd)));
      color = mix(color, vec3(1.0), 1.0 - smoothstep(-feather, feather, thumb));
    }
  #endif
  return color;
}

vec3 screenColor() {
  // Intersect the fixed front-view ray with the unfolded inner-screen plane.
  float depth = (${innerDepth} - uiReferenceEye.z) / (vUIPosition.z - uiReferenceEye.z);
  vec2 projected = uiReferenceEye.xy + (vUIPosition.xy - uiReferenceEye.xy) * depth;
  vec2 sourceUV = (projected - uiFrame.xy) / uiFrame.zw;
  #ifdef INNER_UI
    float progress = clamp(foldAngle / 1.570796327, 0.0, 1.0);
  #else
    // Anchor the image to the projected hinge-side edge of the outer screen.
    float c = cos(foldAngle), s = sin(foldAngle);
    vec2 hingeEdge = vec2(-0.23396, -0.27463 - ${hingeDepth});
    vec2 foldedEdge = vec2(c * hingeEdge.x + s * hingeEdge.y,
      -s * hingeEdge.x + c * hingeEdge.y + ${hingeDepth});
    float edgeDepth = (${innerDepth} - uiReferenceEye.z) / (foldedEdge.y - uiReferenceEye.z);
    float anchorX = uiReferenceEye.x + (foldedEdge.x - uiReferenceEye.x) * edgeDepth;
    sourceUV.x = uiGradient.x + (projected.x - anchorX) / uiFrame.z;
    float progress = clamp((3.141592654 - foldAngle) / 1.570796327, 0.0, 1.0);
  #endif
  #ifdef PLAYER_UI
    vec3 artwork = texture2D(map, vMapUv).rgb;
    if (progress <= 0.0) return artwork;
    #ifdef INNER_UI
      if (vMapUv.x >= 0.5) return artwork;
    #else
      sourceUV = mix(vMapUv, sourceUV, smoothstep(0.0, 0.06, progress));
    #endif
  #endif
  float edge = (sourceUV.x - uiGradient.x) / (uiGradient.y - uiGradient.x);
  float motion = smoothstep(0.0, 1.0, progress);
  float blurGradient = clamp(edge, 0.0, 1.0);
  float darkenGradient = clamp((edge - 0.2) / 0.8, 0.0, 1.0);
  float effect = motion * pow(darkenGradient, 1.35);
  #ifdef PLAYER_UI
    float radius = (0.009 / uiPixel.y) * motion * pow(blurGradient, 1.35);
  #else
    float radius = 72.0 * motion * pow(blurGradient, 1.35);
  #endif
  vec2 aa = max(fwidth(sourceUV), uiPixel * 0.5);
  vec2 dx = dFdx(sourceUV) / uiPixel;
  vec2 dy = dFdy(sourceUV) / uiPixel;
  float baseLod = log2(max(1.0, max(length(dx), length(dy))));
  vec2 coverage = smoothstep(-aa, aa, sourceUV)
    * (1.0 - smoothstep(vec2(1.0) - aa, vec2(1.0) + aa, sourceUV));
  vec3 color = sampleScreen(sourceUV, baseLod, aa) * coverage.x * coverage.y;
  if (radius > 0.0) {
    // Use the same mip level at zero blur, then increase it continuously.
    float lod = max(baseLod, log2(max(1.0, radius)));
    vec2 footprint = max(aa, uiPixel * radius * 0.75);
    color = vec3(0.0);
    for (int y = -2; y <= 2; y++) {
      for (int x = -2; x <= 2; x++) {
        float wx = x == 0 ? 6.0 : (abs(x) == 1 ? 4.0 : 1.0);
        float wy = y == 0 ? 6.0 : (abs(y) == 1 ? 4.0 : 1.0);
        vec2 sampleUV = sourceUV + vec2(float(x), float(y)) * uiPixel * radius;
        // Blur the image and its coverage together so color spreads into the black margin.
        vec2 coverage = smoothstep(-footprint, footprint, sampleUV)
          * (1.0 - smoothstep(vec2(1.0) - footprint, vec2(1.0) + footprint, sampleUV));
        color += sampleScreen(sampleUV, lod, aa)
          * coverage.x * coverage.y * wx * wy / 256.0;
      }
    }
  }
  return color * (1.0 - min(1.0, effect * 2.0));
}
`;

for (const [kind, screen] of Object.entries(screens)) {
  for (const material of [screen.material, screen.bloomMaterial]) {
    const player = material === screen.bloomMaterial;
    const inner = kind === 'inner';
    material.onBeforeCompile = shader => {
      shader.uniforms.foldAngle = bend;
      shader.uniforms.uiReferenceEye = { value: uiReferenceEye };
      if (player) {
        const { width, height } = material.map.image;
        shader.uniforms.uiFrame = { value: inner ? innerUIFrame : outerUIFrame };
        shader.uniforms.uiGradient = { value: new THREE.Vector2(inner ? .5 : 0, inner ? 0 : 1) };
        shader.uniforms.uiPixel = { value: new THREE.Vector2(1 / width, 1 / height) };
        if (inner) shader.uniforms.bloomProgress = bloomProgress;
      } else {
        shader.uniforms.uiFrame = screen.frame;
        shader.uniforms.uiGradient = screen.gradient;
        shader.uniforms.uiPixel = screen.pixel;
      }
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_pars_fragment>', `
        #include <map_pars_fragment>
        ${inner ? '#define INNER_UI' : ''}
        ${player ? '#define PLAYER_UI' : ''}
        ${screenShader}
      `).replace('#include <map_fragment>', 'diffuseColor.rgb *= screenColor();');
      shader.vertexShader = `varying vec3 vUIPosition;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
        vUIPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #include <project_vertex>
      `);
    };
    material.customProgramCacheKey = () => `projected-screen-${kind}-${player}`;
  }
}

try {
  const model = await new USDLoader().loadAsync('./assets/iPhone_Duo_Render.usdc');
  model.scale.multiplyScalar(100);
  model.updateMatrixWorld(true);
  const count = { moving: 0, fixed: 0, flexible: 0 };
  model.traverse(object => {
    if (!object.isMesh) return;
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
    geometry.translate(0, -5.8974, 0);
    let ancestor = object;
    while (ancestor && !['upTUAKvMVkPOMKq', 'SiftyleUEEZwLhF'].includes(ancestor.name)) ancestor = ancestor.parent;
    const moving = ancestor?.name === 'upTUAKvMVkPOMKq';
    const flexible = ['JnJdTkxbQgUtLwU', 'xdyyaajWsatVNxN', 'UXtsBZYlaUvHoEh', 'MvKPXGSdYDVvSpk'].includes(object.name);
    const kind = object.name === 'UXtsBZYlaUvHoEh' ? 'inner' : object.name === 'hhgAIoCGsHXeDPY' ? 'outer' : null;
    const material = kind ? screens[kind].bloomMaterial : object.material.clone();
    if (kind) {
      const p = geometry.attributes.position;
      const uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) {
        uv[i * 2] = kind === 'inner' ? (p.getX(i) + 7.89935) / 15.7987 : (-.23396 - p.getX(i)) / 7.73936;
        uv[i * 2 + 1] = kind === 'inner' ? (p.getY(i) + 5.8974 - .34562) / 11.1035 : (p.getY(i) + 5.8974 - .27173) / 11.2513;
      }
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = object.name;
    mesh.frustumCulled = false;
    if (kind) screens[kind].mesh = mesh;
    if (flexible) {
      foldScreens.push(prepareFlexibleScreen(mesh, hingeDepth));
      phone.add(mesh);
    } else if (moving) {
      mesh.position.z = -hingeDepth;
      cover.add(mesh);
    } else {
      phone.add(mesh);
    }
    count[flexible ? 'flexible' : moving ? 'moving' : 'fixed']++;
  });
  console.info('Official model ready', JSON.stringify({ ...count, sourceMeshes: count.moving + count.fixed + count.flexible, innerUI: true, outerUI: true, fixedHalf: 'rear camera' }));
  bloomGeometry = addBloomGeometry(phone, bloom, innerUIFrame, innerDepth, hingeDepth);
  document.querySelector('#artwork-picker').hidden = false;
  document.querySelectorAll('button, input').forEach(element => element.disabled = false);
  ready = true;
  setTheme('bloom');
} catch (error) {
  alert('Unable to load the model. Refresh the page to try again.');
  console.error(error);
}
let lastTime = performance.now();
function renderComparison() {
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  for (const [view, viewCamera, rotation] of [[closedView, closedCamera, Math.PI], [openView, openCamera, 0]]) {
    const y = height - view.y - view.height;
    renderer.setViewport(view.x, y, view.width, view.height);
    renderer.setScissor(view.x, y, view.width, view.height);
    applyFold(rotation);
    bloomGeometry.disc.pivot.visible = viewCamera === openCamera;
    renderer.render(scene, viewCamera);
  }
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, width, height);
}
renderer.setAnimationLoop(now => {
  const elapsed = Math.max((now - lastTime) / 1000, 0);
  const delta = Math.min(elapsed, .05);
  lastTime = now;
  if (ready && foldPlaying) {
    phase = (phase + delta) % 8.6;
    let value;
    if (phase < 1.2) value = 180;
    else if (phase < 4.3) value = 90 * (1 + Math.cos((phase - 1.2) / 3.1 * Math.PI));
    else if (phase < 5.5) value = 0;
    else value = 90 * (1 - Math.cos((phase - 5.5) / 3.1 * Math.PI));
    setAngle(value);
  } else if (transition) {
    transition.elapsed += delta;
    const progress = Math.min(transition.elapsed / 1.4, 1);
    const ease = progress * progress * (3 - 2 * progress);
    setAngle(THREE.MathUtils.lerp(transition.from, transition.to, ease));
    if (progress === 1) transition = null;
  }
  if (ready) {
    bloom.update(elapsed);
    bloomProgress.value = bloom.state.progress;
    if (discAlbumVersion !== bloom.albumVersion) {
      discAlbumVersion = bloom.albumVersion;
      bloomGeometry.disc.reset();
      syncDiscControl();
    }
  }
  if (comparing && closedView && openView) {
    bloomGeometry.update(delta, openCamera);
    renderComparison();
    return;
  }
  controls.update();
  if (ready) bloomGeometry.update(delta, camera);
  renderer.render(scene, camera);
});

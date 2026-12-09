import { CanvasTexture, SRGBColorSpace } from 'three';
import { albumAsset, albums, loadArtwork, loadImage } from './albums.js';
import { layout, reference } from './inner-layout.js';

function canvasFor(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}

function paintPhoto(context, image) {
  const { width, height } = context.canvas;
  const scale = Math.max(width / image.width, height / image.height);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  context.fillStyle = '#91aac8';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, (image.width - sourceWidth) / 2, (image.height - sourceHeight) / 2,
    sourceWidth, sourceHeight, 0, 0, width, height);
}

export function bindArtworkPicker(bloom) {
  const status = document.querySelector('#artwork-status');
  const pending = { outer: 0, inner: 0 };
  for (const kind of Object.keys(pending)) {
    const input = document.querySelector(`#bloom-${kind}-upload`);
    const button = document.querySelector(`[data-artwork="${kind}"]`);
    button.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      input.value = '';
      const version = ++pending[kind];
      const albumVersion = bloom.albumVersion;
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
        if (version !== pending[kind] || albumVersion !== bloom.albumVersion) return;
        bloom.setArtwork(kind, image);
        status.textContent = kind === 'outer' ? '已更换外屏封面' : '已更换内屏封面';
      } catch {
        if (version === pending[kind] && albumVersion === bloom.albumVersion) {
          status.textContent = '无法打开这张图片';
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    });
  }
  document.querySelector('#artwork-reset').addEventListener('click', () => {
    pending.outer++;
    pending.inner++;
    bloom.resetArtwork();
    status.textContent = '已恢复专辑封面';
  });
}

function paintTitle(context, title, x, y, size) {
  const { width, height } = context.canvas;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#fffdf9';
  context.font = `italic ${width * size}px "Times New Roman", serif`;
  context.fillText(title, width * x, height * y, width * .77);
}

async function loadTracks(album) {
  // Short local tracks can be buffered once and seeked even on static servers without Range support.
  const filenames = new Set(album.tracks.map(([, filename]) => filename));
  const files = await Promise.all(Array.from(filenames, async filename => {
    try {
      const response = await fetch(albumAsset(album, `${filename}.mp3`));
      return [filename, response.ok ? await response.blob() : null];
    } catch {
      return [filename, null];
    }
  }));
  return new Map(files);
}

export async function loadBloom(anisotropy, screenAspects) {
  let album = albums[0];
  let albumVersion = 0;
  const [outerPlastic, innerPlastic, originalArtwork, originalTracks] = await Promise.all([
    loadImage(new URL('./outer-plastic.webp', import.meta.url)),
    loadImage(new URL('./inner-plastic.webp', import.meta.url)),
    loadArtwork(album),
    loadTracks(album),
  ]);
  let artwork = originalArtwork;
  let audioFiles = originalTracks;
  let audioURL = null;
  const artworkCache = new Map([[album.id, originalArtwork]]);

  function texture(source) {
    const result = new CanvasTexture(source);
    result.colorSpace = SRGBColorSpace;
    result.anisotropy = anisotropy;
    return result;
  }

  const coverArt = canvasFor(Math.round(1536 * screenAspects.outer), 1536);
  const discArt = canvasFor(1280, 1280);
  const innerArt = canvasFor(2 * Math.round(768 * screenAspects.inner), 1536);
  const innerBase = canvasFor(innerArt.canvas.width, innerArt.canvas.height);
  const textures = {
    outer: texture(coverArt.canvas),
    inner: texture(innerArt.canvas),
    disc: texture(discArt.canvas),
  };
  const state = { progress: 0, spin: 0 };

  let active = 0;
  let spinning = false;
  let speed = 0;
  let seekPreview = null;
  let pendingSeek = null;
  let pausedTrack = null;
  let focus = -1;
  const player = document.querySelector('#album-player');
  const audio = player.querySelector('audio');
  const fadeSeconds = .024;
  let nativeVolume;
  let volumeRamp = 0;
  let audioContext;
  let gain;
  let fadingOut;
  let playbackRequest = 0;
  const picker = document.querySelector('#album-cards');
  const musicPlay = player.querySelector('#music-play');
  const musicPlayIcon = musicPlay.querySelector('[data-music-play]');
  const musicPauseIcon = musicPlay.querySelector('[data-music-pause]');
  const status = document.querySelector('#playback-note');
  const keyboard = document.querySelector('#bloom-keyboard');
  const seekControl = keyboard.querySelector('input');
  const maxTracks = Math.max(...albums.map(record => record.tracks.length));
  const trackButtons = Array.from({ length: maxTracks }, (_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => select(i, true));
    button.addEventListener('focus', () => setFocus(i));
    button.addEventListener('blur', () => setFocus(-1));
    keyboard.insertBefore(button, seekControl);
    return button;
  });
  seekControl.addEventListener('input', () => seek(Number(seekControl.value) / 1000));
  seekControl.addEventListener('focus', () => setFocus(maxTracks));
  seekControl.addEventListener('blur', () => setFocus(-1));
  const albumButtons = albums.map(record => {
    const button = document.createElement('button');
    button.type = 'button';
    button.disabled = true;
    button.className = 'album-card';
    button.setAttribute('aria-label', record.title);
    const cover = document.createElement('img');
    cover.src = albumAsset(record, 'cover.webp');
    cover.alt = '';
    cover.width = cover.height = 32;
    button.append(cover);
    button.addEventListener('click', () => selectAlbum(record));
    return button;
  });
  picker.append(...albumButtons);
  musicPlay.addEventListener('click', () => select(active, true));

  let selection = 0;
  async function selectAlbum(record) {
    const request = ++selection;
    status.textContent = '';
    if (record === album) return;
    try {
      const [images, tracks] = await Promise.all([
        artworkCache.get(record.id) ?? loadArtwork(record),
        loadTracks(record),
      ]);
      artworkCache.set(record.id, images);
      if (request !== selection) return;
      const playback = ++playbackRequest;
      const fade = fadeOut();
      if (fade) await fade;
      if (playback !== playbackRequest) return;
      if (request !== selection) {
        if (!audio.paused && !audio.ended) rampGain(1);
        return;
      }
      album = record;
      artwork = images;
      audioFiles = tracks;
      albumVersion++;
      focus = -1;
      state.spin = 0;
      speed = 0;
      document.querySelector('#artwork-status').textContent = '';
      updateAlbum();
      paintOuter();
      paintInner();
    } catch {
      if (request !== selection) return;
      status.textContent = 'Could not open this album';
    }
  }

  audio.addEventListener('playing', () => { spinning = true; });
  audio.addEventListener('waiting', () => { spinning = false; });
  audio.addEventListener('play', paintTrackList);
  audio.addEventListener('seeked', finishSeek);
  audio.addEventListener('pause', () => {
    spinning = false;
    paintTrackList();
  });
  audio.addEventListener('ended', () => {
    if (!audio.ended || fadingOut) return;
    spinning = false;
    select((active + 1) % album.tracks.length);
  });
  audio.addEventListener('error', () => {
    pendingSeek = null;
    spinning = false;
    status.textContent = 'Could not load this track';
    paintTrackList();
  });

  function setFocus(index) {
    focus = index;
    paintTrackList();
  }

  function paintOuter(photo) {
    const { width, height } = coverArt.canvas;
    if (photo) {
      paintPhoto(coverArt, photo);
      paintTitle(coverArt, album.title, .56, .225, .144);
    } else {
      coverArt.drawImage(artwork.outer, 0, 0, width, height);
      if (artwork.original) {
        paintTitle(coverArt, album.title, .57, .225, .144);
        paintTitle(coverArt, 'Troye Sivan', .57, .299, .045);
      }
    }
    coverArt.drawImage(outerPlastic, 0, 0, width, height);
    textures.outer.needsUpdate = true;
  }

  function paintSpread(context, image) {
    const { width, height } = context.canvas;
    const fold = image.width * (reference.fold - reference.left) / (reference.right - reference.left);
    const pageWidth = width / 2;
    // Normalize the photographed seam to the center of the model's equal-width leaves.
    context.drawImage(image, 0, 0, fold, image.height, 0, 0, pageWidth, height);
    context.drawImage(image, fold, 0, image.width - fold, image.height, pageWidth, 0, pageWidth, height);
  }

  function paintInner(photo) {
    const { width, height } = innerBase.canvas;
    if (photo) {
      paintPhoto(innerBase, photo);
      paintPhoto(discArt, photo);
      paintTitle(discArt, album.title, .50, .159, .124);
    } else {
      if (artwork.original) paintSpread(innerBase, artwork.inner);
      else innerBase.drawImage(artwork.inner, 0, 0, width, height);
      discArt.drawImage(artwork.disc, 0, 0, discArt.canvas.width, discArt.canvas.height);
      if (artwork.original) {
        paintTitle(discArt, album.title, .50, .148, .125);
        paintTitle(discArt, 'Troye Sivan', .50, .238, .039);
      }
    }
    if (photo || !artwork.original) paintSpread(innerBase, innerPlastic);
    textures.disc.needsUpdate = true;
    paintTrackList();
  }

  function paintTrackList() {
    const tracks = album.tracks;
    const playing = !audio.paused && !audio.ended;
    const width = innerArt.canvas.width / 2;
    const { height } = innerArt.canvas;
    const titleWidth = width * (layout.iconX - layout.titleLeft - .035);
    innerArt.drawImage(innerBase.canvas, 0, 0);
    innerArt.font = `300 ${width * .044}px "Helvetica Neue", Arial, sans-serif`;
    innerArt.textBaseline = 'middle';
    trackButtons.forEach((button, i) => { button.hidden = i >= tracks.length; });
    tracks.forEach(([title, , seconds], i) => {
      const y = height * (layout.firstRow + i * layout.rowGap);
      const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      innerArt.textAlign = 'left';
      innerArt.fillStyle = 'rgba(255,255,255,.66)';
      innerArt.fillText(String(i + 1).padStart(2, '0'), width * layout.trackLeft, y);
      innerArt.fillStyle = '#fff';
      innerArt.fillText(title, width * layout.titleLeft, y, titleWidth);
      innerArt.textAlign = 'right';
      innerArt.fillText(time, width * layout.trackRight, y);

      const button = trackButtons[i];
      button.textContent = `${i === active && playing ? 'Pause' : 'Play'} ${title}, ${time}`;
      button.setAttribute('aria-current', String(i === active));
      if (i !== active) return;
      const x = width * layout.iconX;
      const halfHeight = width * .018;
      if (playing) {
        innerArt.fillRect(x - halfHeight, y - halfHeight, halfHeight * .67, halfHeight * 2);
        innerArt.fillRect(x + halfHeight * .33, y - halfHeight, halfHeight * .67, halfHeight * 2);
      } else {
        innerArt.beginPath();
        innerArt.moveTo(x - halfHeight * .75, y - halfHeight);
        innerArt.lineTo(x + halfHeight, y);
        innerArt.lineTo(x - halfHeight * .75, y + halfHeight);
        innerArt.fill();
      }
    });
    if (focus >= 0) {
      const y = focus === maxTracks ? layout.seekY : layout.firstRow + focus * layout.rowGap;
      const halfHeight = width * (focus === maxTracks ? .050 : .042);
      innerArt.strokeStyle = '#fff';
      innerArt.lineWidth = width * .004;
      innerArt.beginPath();
      innerArt.roundRect(width * .079, y * height - halfHeight, width * .814,
        halfHeight * 2, width * .018);
      innerArt.stroke();
    }
    musicPlay.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${tracks[active][0]}`);
    musicPlayIcon.toggleAttribute('hidden', playing);
    musicPauseIcon.toggleAttribute('hidden', !playing);
    player.querySelector('#album-track').textContent = tracks[active][0];
    textures.inner.needsUpdate = true;
  }

  function trackDuration() {
    if (pausedTrack) return pausedTrack.duration;
    return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : album.tracks[active][2];
  }

  function syncProgress() {
    const time = pausedTrack?.time ?? audio.currentTime;
    const progress = seekPreview ?? pendingSeek?.progress ?? Math.min(1, time / trackDuration());
    state.progress = progress;
    const value = Math.round(progress * 1000);
    if (seekControl.valueAsNumber !== value) seekControl.valueAsNumber = value;
  }

  function loadTrack(index) {
    active = index;
    spinning = false;
    seekPreview = null;
    pendingSeek = null;
    pausedTrack = null;
    audio.pause();
    rampGain(0, 0);
    const [, filename] = album.tracks[index];
    const file = audioFiles.get(filename);
    const previousURL = audioURL;
    audioURL = file ? URL.createObjectURL(file) : null;
    audio.src = audioURL ?? albumAsset(album, `${filename}.mp3`);
    if (previousURL) URL.revokeObjectURL(previousURL);
    status.textContent = '';
    paintTrackList();
    syncProgress();
  }

  function updateAlbum() {
    albumButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(albums[index] === album)));
    document.querySelector('#exhibit-album').textContent = `《${album.title}》`;
    document.body.dataset.album = album.id;
    loadTrack(0);
  }

  function unlockAudio() {
    if (nativeVolume === undefined) {
      const volume = audio.volume;
      audio.volume = .5;
      nativeVolume = audio.volume === .5;
      audio.volume = nativeVolume ? 0 : volume;
    }
    if (nativeVolume) return;
    if (!audioContext && window.AudioContext) {
      audioContext = new AudioContext({ latencyHint: 'playback' });
      const output = audioContext.createGain();
      output.gain.value = 0;
      audioContext.createMediaElementSource(audio).connect(output).connect(audioContext.destination);
      gain = output.gain;
    }
    audioContext?.resume().catch(() => {});
  }

  async function rampNativeVolume(target, duration) {
    const request = ++volumeRamp;
    const start = audio.volume;
    const startedAt = performance.now();
    while (request === volumeRamp) {
      const ratio = duration ? Math.min(1, (performance.now() - startedAt) / duration) : 1;
      const eased = ratio * ratio * (3 - 2 * ratio);
      audio.volume = start + (target - start) * eased;
      if (ratio === 1 || start === target) return;
      await new Promise(resolve => setTimeout(resolve, 4));
    }
  }

  function rampGain(target, duration = fadeSeconds) {
    if (nativeVolume) return rampNativeVolume(target, duration ? 40 : 0);
    if (!gain) return;
    const now = audioContext.currentTime;
    const current = gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(duration ? current : target, now);
    if (duration) gain.linearRampToValueAtTime(target, now + duration);
    return now + duration;
  }

  function fadeOut() {
    if (fadingOut) return fadingOut;
    if (audio.paused || audio.ended) return;
    if (nativeVolume) {
      fadingOut = rampGain(0).finally(() => { fadingOut = null; });
      return fadingOut;
    }
    if (audioContext?.state !== 'running') return;
    const end = rampGain(0);
    fadingOut = new Promise(resolve => {
      function finish() {
        const remaining = end - audioContext.currentTime;
        if (remaining > 0 && audioContext.state === 'running') {
          setTimeout(finish, remaining * 1000);
          return;
        }
        fadingOut = null;
        resolve();
      }
      setTimeout(finish, fadeSeconds * 1000);
    });
    return fadingOut;
  }

  async function pause() {
    const request = ++playbackRequest;
    const fade = fadeOut();
    if (fade) await fade;
    if (request !== playbackRequest || !audio.src) return;
    pausedTrack = { source: audio.src, time: audio.currentTime, duration: trackDuration() };
    if (pendingSeek?.applied) pendingSeek = null;
    audio.pause();
    rampGain(0, 0);
    // Release the media pipeline during pause while keeping the track's position.
    audio.removeAttribute('src');
    audio.load();
    audioContext?.suspend().catch(() => {});
    spinning = false;
    paintTrackList();
    syncProgress();
  }

  async function select(index, toggle = false) {
    if (index === active && toggle && !audio.paused && !audio.ended) {
      await pause();
      return;
    }
    unlockAudio();
    const request = ++playbackRequest;
    if (index !== active) {
      const fade = fadeOut();
      if (fade) await fade;
      if (request !== playbackRequest) return;
      loadTrack(index);
    }
    status.textContent = '';
    if (pausedTrack) {
      const { source, time } = pausedTrack;
      pausedTrack = null;
      audio.src = source;
      audio.currentTime = time;
    } else if (audio.error) {
      audio.load();
    }
    if (pendingSeek) pendingSeek.playback = request;
    const source = audio.src;
    audio.play().then(() => {
      if (request === playbackRequest && !audio.paused && !pendingSeek) rampGain(1);
    }).catch(error => {
      if (request === playbackRequest && audio.src === source && error.name !== 'AbortError') {
        status.textContent = error.name === 'NotAllowedError' ? 'Press Play to start the music' : 'Could not play this track';
        paintTrackList();
      }
    });
  }

  function finishSeek() {
    if (!pendingSeek?.applied || audio.seeking) return;
    const { playback, resume } = pendingSeek;
    pendingSeek = null;
    syncProgress();
    if (playback !== playbackRequest || audio.ended) return;
    if (!audio.paused) rampGain(1);
    else if (resume) select(active);
  }

  async function seek(fraction) {
    const progress = Math.max(0, Math.min(1, fraction));
    if (seekPreview !== null) {
      seekPreview = progress;
      syncProgress();
      return;
    }
    const request = { progress, playback: playbackRequest, resume: !audio.paused && !audio.ended };
    pendingSeek = request;
    syncProgress();
    const fade = fadeOut();
    if (fade) await fade;
    if (pendingSeek !== request) return;
    const time = progress * trackDuration();
    if (pausedTrack) {
      pausedTrack.time = time;
      pendingSeek = null;
      syncProgress();
      return;
    }
    audio.currentTime = time;
    request.applied = true;
    finishSeek();
  }

  paintOuter();
  updateAlbum();
  paintInner();

  return {
    state,
    textures,
    get albumVersion() { return albumVersion; },
    pause,
    setArtwork(kind, image) {
      if (kind === 'outer') paintOuter(image);
      else paintInner(image);
    },
    resetArtwork() {
      paintOuter();
      paintInner();
    },
    update(delta) {
      syncProgress();
      const target = spinning ? Math.PI / 5 : 0;
      const easing = 1 - Math.exp(-5 * delta);
      state.spin = (state.spin + target * delta
        + (speed - target) * easing / 5) % (2 * Math.PI);
      speed += (target - speed) * easing;
    },
    hit(x, y) {
      if (x < .055 || x > .94) return null;
      if (Math.abs(y - layout.seekY) <= .051) return { seek: true };
      const row = Math.round((y - layout.firstRow) / layout.rowGap);
      if (row < 0 || row >= album.tracks.length) return null;
      if (Math.abs(y - layout.firstRow - row * layout.rowGap) > layout.rowGap * .47) return null;
      return { row, toggle: Math.abs(x - layout.iconX) < .063 };
    },
    activate(hit) {
      select(hit.row, hit.toggle);
    },
    seekAt(x) {
      seek((x - layout.seekLeft) / (layout.seekRight - layout.seekLeft));
    },
    setSeeking(value) {
      if (value) {
        seekPreview = state.progress;
      } else if (seekPreview !== null) {
        const progress = seekPreview;
        seekPreview = null;
        seek(progress);
      }
    },
  };
}

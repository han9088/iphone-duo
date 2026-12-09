export const albums = [
  {
    id: 'bloom',
    title: 'Bloom',
    tracks: [
      ['Morning Dew', 'morning-dew', 35],
      ['First Petal', 'first-petal', 31],
      ['Open Window', 'open-window', 40],
      ['Dappled Light', 'morning-dew', 35],
      ['White Clover', 'first-petal', 31],
      ['Sun Shower', 'open-window', 40],
      ['Paper Kite', 'first-petal', 31],
      ['Spring Air', 'morning-dew', 35],
    ],
  },
  {
    id: 'after-rain',
    title: 'After Rain',
    tracks: [
      ['Red Signal', 'red-signal', 31],
      ['Last Train', 'last-train', 33],
      ['Blue Hour', 'red-signal', 31],
      ['Wet Asphalt', 'last-train', 33],
      ['Neon Drift', 'red-signal', 31],
      ['Underpass', 'last-train', 33],
      ['Night Bus', 'red-signal', 31],
      ['First Light', 'last-train', 33],
    ],
  },
  {
    id: 'window-seat',
    title: 'Window Seat',
    tracks: [
      ['Late Breakfast', 'late-breakfast', 32],
      ['One More Cup', 'one-more-cup', 35],
      ['Corner Table', 'late-breakfast', 32],
      ['Side Street', 'one-more-cup', 35],
      ['Sunday Paper', 'late-breakfast', 32],
      ['Half Past Ten', 'one-more-cup', 35],
      ['Warm Porcelain', 'late-breakfast', 32],
      ['Empty Cup', 'one-more-cup', 35],
    ],
  },
  {
    id: 'low-tide',
    title: 'Low Tide',
    tracks: [
      ['Slack Water', 'slack-water', 47],
      ['What the Sand Keeps', 'what-the-sand-keeps', 50],
      ['Driftwood', 'slack-water', 47],
      ['Ebb Line', 'what-the-sand-keeps', 50],
      ['Salt Air', 'slack-water', 47],
      ['Out Beyond', 'what-the-sand-keeps', 50],
      ['Pale Horizon', 'slack-water', 47],
      ['Soundings', 'what-the-sand-keeps', 50],
    ],
  },
];

export function albumAsset(album, filename) {
  return new URL(`./albums/${album.id}/${filename}`, import.meta.url).href;
}

export async function loadArtwork(album) {
  const original = album.id === 'bloom';
  const urls = original
    ? ['cover.jpg', 'booklet.jpg', 'disc.jpg'].map(name => new URL(name, import.meta.url).href)
    : ['outer.webp', 'inner.webp', 'disc.webp'].map(name => albumAsset(album, name));
  const [outer, inner, disc] = await Promise.all(urls.map(loadImage));
  return { outer, inner, disc, original };
}

export async function loadImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// The screen area in the supplied design. The two physical leaves are equal.
export const reference = { left: 610, fold: 955, right: 1306, top: 313, bottom: 794 };
const leftWidth = reference.fold - reference.left;
const rightWidth = reference.right - reference.fold;
const height = reference.bottom - reference.top;

const leftU = x => (x - reference.left) / leftWidth;
const v = y => (y - reference.top) / height;

export const layout = {
  firstRow: v(402), rowGap: 38 / height,
  trackLeft: leftU(657), titleLeft: leftU(694), trackRight: leftU(900),
  iconX: leftU(836), seekY: v(712), seekLeft: leftU(659), seekRight: leftU(902),
  seekLineHeight: .0052, seekLineColor: 0xf3f6fb, seekThumbRadius: .019,
};

const discCenter = { x: 1128, y: 550 };
export const discFit = {
  x: .5 + (discCenter.x - reference.fold) / (2 * rightWidth),
  y: v(discCenter.y),
  radius: 153 / (2 * rightWidth),
  hub: 43 / (2 * rightWidth),
  aspect: height / (2 * rightWidth),
};

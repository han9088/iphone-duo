import {
  CircleGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry,
} from 'three';
import { addDisc } from './disc.js';
import { layout } from './inner-layout.js';

export function addBloomGeometry(phone, bloom, frame, innerDepth, hingeDepth) {
  const group = new Group();
  const lifted = innerDepth + .004;
  const disc = addDisc(group, bloom, frame, lifted);

  const progress = new Group();
  progress.position.z = hingeDepth;
  const pageWidth = frame.z / 2;
  const y = frame.y + (1 - layout.seekY) * frame.w;
  const z = lifted - hingeDepth;
  const line = new Mesh(
    new PlaneGeometry((layout.seekRight - layout.seekLeft) * pageWidth, layout.seekLineHeight * pageWidth),
    new MeshBasicMaterial({ color: layout.seekLineColor, toneMapped: false }),
  );
  line.position.set(frame.x + (layout.seekLeft + layout.seekRight) / 2 * pageWidth, y, z);
  const thumb = new Mesh(
    new CircleGeometry(layout.seekThumbRadius * pageWidth, 32),
    new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  );
  thumb.position.set(0, y, z + .003);
  progress.add(line, thumb);
  group.add(progress);
  phone.add(group);

  return {
    group,
    disc,
    setFold(value) {
      // During the fold, the screen material draws the seek bar in projected image coordinates.
      progress.visible = value === 0;
    },
    update(delta, camera) {
      disc.update(delta, camera);
      thumb.position.x = frame.x + pageWidth
        * (layout.seekLeft + (layout.seekRight - layout.seekLeft) * bloom.state.progress);
    },
  };
}

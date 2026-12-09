import { DynamicDrawUsage } from 'three';

const halfWidth = .35;
const stripWidth = 2 * halfWidth;

export function prepareFlexibleScreen(mesh, hingeDepth) {
  const flat = mesh.geometry;
  const closed = flat.clone();
  const partial = flat.clone();
  partial.attributes.position.setUsage(DynamicDrawUsage);
  partial.attributes.normal.setUsage(DynamicDrawUsage);

  const restPosition = flat.attributes.position.array;
  const restNormal = flat.attributes.normal.array;

  function deform(geometry, angle) {
    const { position, normal } = geometry.attributes;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < restPosition.length; i += 3) {
      const x = restPosition[i];
      if (x >= halfWidth) continue;
      const z = restPosition[i + 2] - hingeDepth;
      let foldedX = c * x + s * z;
      let foldedZ = -s * x + c * z;
      let cosNormal = c;
      let sinNormal = s;
      if (x > -halfWidth) {
        // Match both leaves' positions and tangents at the edges of the flexible strip.
        const t = (x + halfWidth) / stripWidth;
        const t2 = t * t;
        const t3 = t2 * t;
        const startX = -halfWidth * c + s * z;
        const startZ = halfWidth * s + c * z;
        const startTangentX = stripWidth * c;
        const startTangentZ = -stripWidth * s;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = 1 - h00;
        const h11 = t3 - t2;
        foldedX = h00 * startX + h10 * startTangentX + h01 * halfWidth + h11 * stripWidth;
        foldedZ = h00 * startZ + h10 * startTangentZ + h01 * z;

        const dh00 = 6 * t2 - 6 * t;
        const dh10 = 3 * t2 - 4 * t + 1;
        const dh11 = 3 * t2 - 2 * t;
        const dx = dh00 * (startX - halfWidth) + dh10 * startTangentX + dh11 * stripWidth;
        const dz = dh00 * (startZ - z) + dh10 * startTangentZ;
        const length = Math.hypot(dx, dz);
        if (length > 0) {
          cosNormal = dx / length;
          sinNormal = -dz / length;
        }
      }
      position.array[i] = foldedX;
      position.array[i + 2] = foldedZ + hingeDepth;
      normal.array[i] = cosNormal * restNormal[i] + sinNormal * restNormal[i + 2];
      normal.array[i + 2] = -sinNormal * restNormal[i] + cosNormal * restNormal[i + 2];
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  }

  // Compare alternates between these poses every frame.
  deform(closed, Math.PI);
  return angle => {
    if (angle === 0) {
      mesh.geometry = flat;
    } else if (angle === Math.PI) {
      mesh.geometry = closed;
    } else {
      deform(partial, angle);
      mesh.geometry = partial;
    }
  };
}

import {
  CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, Quaternion, RingGeometry, Vector2, Vector3,
} from 'three';
import { discFit } from './inner-layout.js';

function reflectiveBack(radius, printInner, printOuter) {
  const material = new MeshStandardMaterial({ color: 0xc8d1dc, metalness: .97, roughness: .09 });
  material.onBeforeCompile = shader => {
    const varyings = `
      varying vec2 vDiscPosition;
      varying vec3 vDiscRadial;
      varying vec3 vDiscTangent;
    `;
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <project_vertex>', `
      vDiscPosition = position.xy / ${radius};
      vDiscRadial = mat3(modelViewMatrix) * vec3(position.xy, 0.0);
      vDiscTangent = mat3(modelViewMatrix) * vec3(-position.y, position.x, 0.0);
      #include <project_vertex>
    `);
    shader.fragmentShader = varyings + shader.fragmentShader.replace('void main() {', `
      vec3 discDiffraction(vec3 light, vec3 eye, vec3 normal) {
        // Groove spacing maps the radial component of each diffraction order to wavelength.
        vec3 path = eye + light;
        float across = abs(dot(path, normalize(vDiscRadial)));
        float along = dot(path, normalize(vDiscTangent)) * 6.4;
        vec3 wavelengths = vec3(0.635, 0.535, 0.455);
        vec3 first = (1.6 * across - wavelengths) / 0.043;
        vec3 second = (0.8 * across - wavelengths) / 0.043;
        vec3 spectrum = exp(-first * first) + 0.74 * exp(-second * second);
        return spectrum * exp(-along * along) * smoothstep(-0.04, 0.28, dot(normal, light));
      }
      void main() {
    `).replace('#include <opaque_fragment>', `
      float radius = length(vDiscPosition);
      float dataArea = smoothstep(${printInner / radius + .025}, ${printInner / radius + .048}, radius)
        * (1.0 - smoothstep(${printOuter / radius - .018}, ${printOuter / radius}, radius));
      float track = radius * 280.0;
      float grooves = cos(track) * (1.0 - smoothstep(0.4, 2.0, fwidth(track)));
      vec3 eye = normalize(vViewPosition);
      vec3 reflection = (vec4(reflect(-eye, normal), 0.0) * viewMatrix).xyz;
      float strip = abs(dot(reflection, vec3(0.82, 0.57, 0.0)) - 0.035);
      float softbox = 1.0 - smoothstep(0.025, 0.085, strip);
      outgoingLight *= mix(0.22, 0.36 + 0.045 * grooves, dataArea);
      outgoingLight += softbox * vec3(0.26, 0.31, 0.38);
      vec3 fill = mat3(viewMatrix) * vec3(0.49, -0.19, 0.85);
      outgoingLight += dataArea * 0.55 * discDiffraction(fill, eye, normal);
      #if NUM_DIR_LIGHTS > 0
        outgoingLight += dataArea * discDiffraction(directionalLights[0].direction, eye, normal);
      #endif
      #include <opaque_fragment>
    `);
  };
  return material;
}

function clearPolycarbonate() {
  const material = new MeshPhysicalMaterial({
    color: 0xe5edf5, roughness: .16, clearcoat: 1, clearcoatRoughness: .12,
    opacity: .11, transparent: true, depthWrite: false,
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      float glint = min(length(totalSpecular) * 0.17, 0.18);
      diffuseColor.a += 0.38 * grazing * grazing + glint;
      #include <opaque_fragment>
    `);
  };
  return material;
}

export function addDisc(parent, bloom, frame, depth) {
  const radius = discFit.radius * frame.z;
  const hole = radius * .125;
  const printInner = discFit.hub * frame.z;
  const printOuter = radius * .976;
  const thickness = .075;
  const surface = thickness / 2;
  const bevel = thickness * .3;
  const segments = 160;
  const pivot = new Group();
  const seat = new Vector3(frame.x + discFit.x * frame.z, frame.y + (1 - discFit.y) * frame.w, depth);
  const seatAspect = frame.w / (frame.z * discFit.aspect);
  const seatScale = new Vector3(1, seatAspect, 1);
  pivot.position.copy(seat);
  pivot.scale.copy(seatScale);
  parent.add(pivot);

  const ring = new RingGeometry(printInner, printOuter, segments);
  const { position, uv } = ring.attributes;
  // Keep the texture registered to the whole disc as the clear rim trims the print.
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, .5 + position.getX(i) / (2 * radius), .5 + position.getY(i) / (2 * radius));
  }
  const front = new Mesh(ring, new MeshBasicMaterial({ map: bloom.textures.disc, toneMapped: false }));
  const back = new Mesh(ring, reflectiveBack(radius, printInner, printOuter));
  front.position.z = surface;
  back.position.z = -surface;
  back.rotation.y = Math.PI;

  const ridge = radius * .209;
  const raisedRim = surface + .028;
  const wallHalfHeight = surface - bevel;
  const hubFace = [
    [printInner, surface], [ridge + 2 * bevel, surface], [ridge + bevel, raisedRim],
    [ridge - bevel, raisedRim], [ridge - 2 * bevel, surface], [hole + bevel, surface], [hole, wallHalfHeight],
  ];
  const hubProfile = [
    ...hubFace.map(([r, height]) => [r, -height]).reverse(), ...hubFace, [hole, -wallHalfHeight],
  ].map(([r, height]) => new Vector2(r, height));
  const rimProfile = [
    [printOuter, -surface], [radius - bevel, -surface], [radius, -wallHalfHeight],
    [radius, wallHalfHeight], [radius - bevel, surface], [printOuter, surface],
  ].map(([r, height]) => new Vector2(r, height));
  const plastic = clearPolycarbonate();
  const hub = new Mesh(new LatheGeometry(hubProfile, segments), plastic);
  const rim = new Mesh(new LatheGeometry(rimProfile, segments), plastic);
  hub.rotation.x = rim.rotation.x = Math.PI / 2;
  pivot.add(front, back, hub, rim);

  // The hub and the edge are still easy to grab with a fingertip.
  const hitArea = new Mesh(new CylinderGeometry(radius, radius, thickness, 64), front.material);
  hitArea.rotation.x = Math.PI / 2;
  hitArea.visible = false;
  pivot.add(hitArea);

  const inspectionDistance = 8;
  const viewMin = new Vector2();
  const viewMax = new Vector2();
  const inspectionScale = new Vector3();
  const inspectionPosition = new Vector3();
  const inspectionRotation = new Quaternion();
  const direction = new Vector3();
  const step = new Quaternion();
  const flat = new Quaternion();
  const facing = new Quaternion();
  let ejected = false;
  let travel = 0;
  let spinOffset = 0;

  return {
    pivot,
    hitArea,
    get ejected() { return ejected; },
    get lifted() { return travel > 0; },
    toggle() {
      ejected = !ejected;
    },
    reset() {
      ejected = false;
      travel = spinOffset = 0;
    },
    rotate(dx, dy) {
      if (!ejected || (!dx && !dy)) return;
      direction.set(dy, dx, 0).normalize();
      inspectionRotation.premultiply(step.setFromAxisAngle(direction, Math.hypot(dx, dy) * Math.PI / 180));
      inspectionRotation.normalize();
    },
    update(delta, camera) {
      travel = Math.min(1, Math.max(0, travel + (ejected ? 1 : -1) * delta / .44));
      const amount = travel * travel * (3 - 2 * travel);
      hitArea.scale.y = 1 + 7 * amount;
      if (travel === 0) {
        pivot.position.copy(seat);
        pivot.scale.copy(seatScale);
        pivot.quaternion.identity();
        inspectionRotation.identity();
        front.rotation.z = -bloom.state.spin + spinOffset;
        return;
      }
      camera.updateMatrixWorld();
      camera.getViewBounds(inspectionDistance, viewMin, viewMax);
      const nearestEdge = Math.min(-viewMin.x, viewMax.x, -viewMin.y, viewMax.y) * .96;
      // Leave enough room for the rim to stay in view as the disc tilts toward the camera.
      const maxRadius = nearestEdge / Math.hypot(1, nearestEdge / inspectionDistance);
      inspectionScale.setScalar(Math.min(.24, maxRadius / radius));
      inspectionPosition.set(0, 0, -inspectionDistance).applyMatrix4(camera.matrixWorld);
      pivot.position.lerpVectors(seat, inspectionPosition, amount);
      pivot.scale.lerpVectors(seatScale, inspectionScale, amount);
      facing.copy(camera.quaternion).multiply(inspectionRotation);
      pivot.quaternion.slerpQuaternions(flat, facing, amount);
      spinOffset = front.rotation.z + bloom.state.spin;
    },
  };
}

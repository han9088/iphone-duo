import {
  CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, Quaternion, RingGeometry, Vector2, Vector3,
} from 'three';
import { discFit } from './inner-layout.js';

function reflectiveBack(radius, printInner) {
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
        float along = dot(path, normalize(vDiscTangent)) * 5.4;
        vec3 wavelengths = vec3(0.635, 0.535, 0.455);
        vec3 first = (1.6 * across - wavelengths) / 0.056;
        vec3 second = (0.8 * across - wavelengths) / 0.056;
        vec3 spectrum = exp(-first * first) + 0.74 * exp(-second * second);
        return spectrum * exp(-along * along) * smoothstep(-0.04, 0.28, dot(normal, light));
      }
      void main() {
    `).replace('#include <opaque_fragment>', `
      float radius = length(vDiscPosition);
      float dataArea = smoothstep(${printInner / radius + .025}, ${printInner / radius + .048}, radius)
        * (1.0 - smoothstep(0.975, 0.99, radius));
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

export function addDisc(parent, bloom, frame, depth) {
  const radius = discFit.radius * frame.z;
  const hole = radius * .11;
  const printInner = discFit.hub * frame.z;
  const thickness = .075;
  const pivot = new Group();
  const seat = new Vector3(frame.x + discFit.x * frame.z, frame.y + (1 - discFit.y) * frame.w, depth);
  const seatAspect = frame.w / (frame.z * discFit.aspect);
  const seatScale = new Vector3(1, seatAspect, 1);
  pivot.position.copy(seat);
  pivot.scale.copy(seatScale);
  parent.add(pivot);

  const ring = new RingGeometry(printInner, radius, 160);
  const front = new Mesh(ring, new MeshBasicMaterial({ map: bloom.textures.disc, toneMapped: false }));
  const back = new Mesh(ring, reflectiveBack(radius, printInner));
  front.position.z = thickness / 2;
  back.position.z = -thickness / 2;
  back.rotation.y = Math.PI;
  const surface = thickness / 2;
  const raisedRim = surface + .032;
  const hubProfile = [
    [hole, -.018], [hole + .03, -surface], [hole + .07, -raisedRim],
    [hole + .12, -raisedRim], [hole + .17, -surface], [printInner, -surface],
    [printInner, surface], [hole + .17, surface], [hole + .12, raisedRim],
    [hole + .07, raisedRim], [hole + .03, surface], [hole, .018], [hole, -.018],
  ].map(([radius, height]) => new Vector2(radius, height));
  const hub = new Mesh(new LatheGeometry(hubProfile, 128), new MeshPhysicalMaterial({
    color: 0xdce8f7, roughness: .21, clearcoat: 1, clearcoatRoughness: .09,
    opacity: .4, transparent: true, depthWrite: false,
  }));
  hub.rotation.x = Math.PI / 2;
  const rim = new Mesh(new CylinderGeometry(radius, radius, thickness, 160, 1, true),
    new MeshStandardMaterial({ color: 0xaab7c6, metalness: .7, roughness: .28 }));
  rim.rotation.x = Math.PI / 2;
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
      const rightEdge = viewMax.x * .96;
      const x = Math.min(1.78, rightEdge * .65);
      // Leave enough room for the rim to stay in view as the disc tilts toward the camera.
      const maxRadius = (rightEdge - x) / Math.hypot(1, rightEdge / inspectionDistance);
      inspectionScale.setScalar(Math.min(.24, maxRadius / radius));
      inspectionPosition.set(x, .64, -inspectionDistance).applyMatrix4(camera.matrixWorld);
      pivot.position.lerpVectors(seat, inspectionPosition, amount);
      pivot.scale.lerpVectors(seatScale, inspectionScale, amount);
      facing.copy(camera.quaternion).multiply(inspectionRotation);
      pivot.quaternion.slerpQuaternions(flat, facing, amount);
      spinOffset = front.rotation.z + bloom.state.spin;
    },
  };
}

import * as THREE from 'three';

export function bindBloomInteraction(canvas, bloom, { hingeDepth, innerDepth, innerFrame, referenceEye, getView, toggleDisc }) {
  const pointer = new THREE.Vector2();
  const picker = new THREE.Raycaster();
  const hinge = new THREE.Vector3(0, 0, hingeDepth);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const localRay = new THREE.Ray();
  const hitPoint = new THREE.Vector3();
  const fixedHit = new THREE.Vector3();
  const fixedHalf = new THREE.Box3(new THREE.Vector3(.35, innerFrame.y, -.34),
    new THREE.Vector3(7.96, innerFrame.y + innerFrame.w, innerDepth));
  let gesture;

  function pointRay(event, dragging = false) {
    const state = getView();
    if (!state) return null;
    const { view, camera } = state;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - view.x;
    const y = event.clientY - rect.top - view.y;
    if (!dragging && (x < 0 || x > view.width || y < 0 || y > view.height)) return null;
    camera.updateMatrixWorld();
    pointer.set(x / view.width * 2 - 1, 1 - y / view.height * 2);
    picker.setFromCamera(pointer, camera);
    return state;
  }

  function bookletPoint({ bend }, dragging = false) {
    // Undo the cover rotation. Booklet controls live entirely left of the flexible strip.
    const rotation = -bend;
    localRay.origin.copy(picker.ray.origin).sub(hinge).applyAxisAngle(yAxis, rotation).add(hinge);
    localRay.direction.copy(picker.ray.direction).applyAxisAngle(yAxis, rotation);
    if (localRay.direction.z >= -.0001) return null;
    const distance = (innerDepth - localRay.origin.z) / localRay.direction.z;
    if (distance <= 0) return null;
    if (!dragging && picker.ray.intersectBox(fixedHalf, fixedHit)
      && fixedHit.distanceToSquared(picker.ray.origin) + .0001 < distance * distance) return null;
    if (bend === 0) {
      localRay.at(distance, hitPoint);
    } else {
      // The folded screen shows the unfolded image projected from a fixed front view.
      picker.ray.at(distance, hitPoint);
      const depth = (innerDepth - referenceEye.z) / (hitPoint.z - referenceEye.z);
      hitPoint.lerpVectors(referenceEye, hitPoint, depth);
    }
    return pointer.set((hitPoint.x - innerFrame.x) / (innerFrame.z / 2),
      1 - (hitPoint.y - innerFrame.y) / innerFrame.w);
  }

  function pick(event) {
    const state = pointRay(event);
    if (!state) return null;
    const { disc, discOccluders } = state;
    if (disc.lifted || (state.bend < Math.PI && picker.ray.direction.z < -.0001)) {
      disc.hitArea.updateWorldMatrix(true, false);
      const [hit] = picker.intersectObject(disc.hitArea);
      if (hit) {
        if (disc.ejected) return { disc };
        for (const surface of discOccluders) surface.updateWorldMatrix(true, true);
        if (!picker.intersectObjects(discOccluders)
          .some(surface => surface.distance < hit.distance)) return { disc };
      }
    }
    const point = bookletPoint(state);
    return point && bloom.hit(point.x, point.y);
  }

  function hover(event) {
    const hit = pick(event);
    canvas.style.cursor = hit?.disc?.ejected ? 'grab' : hit?.seek ? 'ew-resize' : hit ? 'pointer' : '';
  }

  function moveDisc(event) {
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.dragged && Math.hypot(dx, dy) < 5) return;
    gesture.dragged = true;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    gesture.hit.disc.rotate(dx, dy);
  }

  canvas.addEventListener('pointerdown', event => {
    if (gesture) {
      event.stopImmediatePropagation();
      return;
    }
    if (!event.isPrimary || event.button !== 0) return;
    const hit = pick(event);
    if (!hit) return;
    gesture = { id: event.pointerId, hit, x: event.clientX, y: event.clientY, dragged: false };
    canvas.setPointerCapture(event.pointerId);
    event.stopImmediatePropagation();
    if (hit.disc?.ejected && event.pointerType === 'mouse') canvas.style.cursor = 'grabbing';
    if (hit.seek) {
      bloom.setSeeking(true);
      bloom.seekAt(pointer.x);
    }
  }, true);
  canvas.addEventListener('pointermove', event => {
    if (gesture) {
      event.stopImmediatePropagation();
      if (gesture.id !== event.pointerId) return;
      if (gesture.hit.disc) {
        moveDisc(event);
      } else if (gesture.hit.seek) {
        const state = pointRay(event, true);
        const point = state && bookletPoint(state, true);
        if (point) bloom.seekAt(point.x);
      }
    } else if (event.pointerType === 'mouse') {
      hover(event);
    }
  }, true);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (gesture?.id !== event.pointerId) return;
      event.stopImmediatePropagation();
      const released = type === 'pointerup';
      if (released && gesture.hit.disc) moveDisc(event);
      const { hit, dragged } = gesture;
      gesture = null;
      if (hit.disc) {
        if (released && !dragged && pick(event)?.disc === hit.disc) toggleDisc();
        if (event.pointerType === 'mouse') hover(event);
      } else if (hit.seek) {
        const state = released && pointRay(event, true);
        const point = state && bookletPoint(state, true);
        if (point) bloom.seekAt(point.x);
        bloom.setSeeking(false);
      } else if (released && pick(event)?.row === hit.row) {
        bloom.activate(hit);
      }
    }, true);
  }
}

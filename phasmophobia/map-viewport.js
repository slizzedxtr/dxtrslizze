const minScale = 1;
const maxScale = 7;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createMapViewport(stage, controls) {
  const frame = document.createElement('div');
  frame.className = 'map-frame';
  const pointers = new Map();
  let drawing;
  let scale = minScale;
  let offsetX = 0;
  let offsetY = 0;
  let fitWidth = 0;
  let fitHeight = 0;
  let dragging = false;
  let suppressClick = false;

  function paint() {
    const limitX = (stage.clientWidth + fitWidth * scale) / 2 - Math.min(55, fitWidth / 2);
    const limitY = (stage.clientHeight + fitHeight * scale) / 2 - Math.min(55, fitHeight / 2);
    offsetX = clamp(offsetX, -limitX, limitX);
    offsetY = clamp(offsetY, -limitY, limitY);
    frame.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale}) translate(-50%, -50%)`;
    controls.out.disabled = scale <= minScale;
    controls.in.disabled = scale >= maxScale;
    controls.reset.textContent = `${Math.round(scale * 100)}%`;
  }

  function fit() {
    if (!drawing || !stage.clientWidth || !stage.clientHeight) return;
    const { width, height } = drawing.viewBox.baseVal;
    const padding = stage.clientWidth < 550 ? 12 : 24;
    const ratio = Math.min((stage.clientWidth - 2 * padding) / width, (stage.clientHeight - 2 * padding) / height);
    fitWidth = width * ratio;
    fitHeight = height * ratio;
    frame.style.width = `${fitWidth}px`;
    frame.style.height = `${fitHeight}px`;
    paint();
  }

  function reset() {
    scale = minScale;
    offsetX = 0;
    offsetY = 0;
    fit();
  }

  function zoomBy(factor, point) {
    const nextScale = clamp(scale * factor, minScale, maxScale);
    if (point) {
      const box = stage.getBoundingClientRect();
      const anchorX = point.x - box.left - box.width / 2;
      const anchorY = point.y - box.top - box.height / 2;
      offsetX = anchorX - (anchorX - offsetX) * nextScale / scale;
      offsetY = anchorY - (anchorY - offsetY) * nextScale / scale;
    } else {
      offsetX *= nextScale / scale;
      offsetY *= nextScale / scale;
    }
    scale = nextScale;
  }

  function changeZoom(factor) {
    zoomBy(factor);
    paint();
  }

  const observer = new ResizeObserver(fit);
  observer.observe(stage);
  controls.out.onclick = () => changeZoom(1 / 1.25);
  controls.in.onclick = () => changeZoom(1.25);
  controls.reset.onclick = reset;

  stage.addEventListener('wheel', (event) => {
    if (!drawing) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
    const delta = clamp(event.deltaY * unit, -240, 240);
    zoomBy(Math.exp(-delta * .002), { x: event.clientX, y: event.clientY });
    paint();
  }, { passive: false });

  function startDrag() {
    dragging = true;
    suppressClick = true;
    stage.classList.add('is-dragging');
    for (const pointerId of pointers.keys()) stage.setPointerCapture(pointerId);
  }

  stage.addEventListener('pointerdown', (event) => {
    if (!drawing || event.button !== 0) return;
    if (!pointers.size) suppressClick = false;
    if (pointers.size >= 2) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) startDrag();
  });

  stage.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    const dx = current.x - previous.x;
    const dy = current.y - previous.y;
    if (!dragging && Math.hypot(dx, dy) < 6) return;
    if (!dragging) startDrag();
    if (pointers.size === 2) {
      const other = [...pointers].find(([id]) => id !== event.pointerId)[1];
      const oldDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const newDistance = Math.hypot(current.x - other.x, current.y - other.y);
      zoomBy(newDistance / Math.max(1, oldDistance), { x: (previous.x + other.x) / 2, y: (previous.y + other.y) / 2 });
      offsetX += dx / 2;
      offsetY += dy / 2;
    } else {
      offsetX += dx;
      offsetY += dy;
    }
    pointers.set(event.pointerId, current);
    paint();
  });

  function endPointer(event) {
    pointers.delete(event.pointerId);
    if (pointers.size) return;
    dragging = false;
    stage.classList.remove('is-dragging');
  }

  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', endPointer);
  stage.addEventListener('pointerleave', (event) => {
    if (!stage.hasPointerCapture(event.pointerId)) endPointer(event);
  });
  stage.addEventListener('lostpointercapture', (event) => {
    if (event.target === stage) endPointer(event);
  });
  stage.addEventListener('click', (event) => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });

  const panKeys = { ArrowLeft: [45, 0], ArrowRight: [-45, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] };
  stage.addEventListener('keydown', (event) => {
    if (!drawing || event.target !== stage) return;
    if (event.key in panKeys) {
      const [dx, dy] = panKeys[event.key];
      offsetX += dx;
      offsetY += dy;
      paint();
    } else if (event.key === '+' || event.key === '=') changeZoom(1.25);
    else if (event.key === '-') changeZoom(1 / 1.25);
    else if (event.key === '0' || event.key === 'Home') reset();
    else return;
    event.preventDefault();
  });

  return {
    show(svg, resetPosition) {
      drawing = svg;
      frame.replaceChildren(svg);
      if (!frame.isConnected) stage.replaceChildren(frame);
      if (resetPosition) reset();
      else fit();
    },
    focusTarget(target, markerSize) {
      if (!target || !stage.clientWidth || !stage.clientHeight) return;
      const bounds = target.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const box = stage.getBoundingClientRect();
      const widthFactor = (markerSize ?? stage.clientWidth * .44) / bounds.width;
      const heightFactor = (markerSize ?? stage.clientHeight * .44) / bounds.height;
      const nextScale = clamp(scale * Math.min(widthFactor, heightFactor), minScale, 3.2);
      const factor = nextScale / scale;
      offsetX = (offsetX + box.left + box.width / 2 - bounds.left - bounds.width / 2) * factor;
      offsetY = (offsetY + box.top + box.height / 2 - bounds.top - bounds.height / 2) * factor;
      scale = nextScale;
      paint();
    },
    disconnect() { observer.disconnect(); },
  };
}

import { viewportConfig } from './calculateLayout.js';
import { onLoad } from './domhelpers.js';

let zoomScale = 1;
let roomPanX = 0;
let roomPanY = 0;
let roomAreaOrigin = null;
let zoomLocked = localStorage.getItem('zoomLocked') === 'true';

export function setRoomAreaOrigin(rect) {
  roomAreaOrigin = rect ? { left: rect.left, top: rect.top } : null;
}

export function getPan() {
  return { x: roomPanX, y: roomPanY };
}

function updateRoomRectangleFromState() {
  if(!roomAreaOrigin) {
    const areaRect = $('#roomArea').getBoundingClientRect();
    roomAreaOrigin = { left: areaRect.left, top: areaRect.top };
  }
  const width = viewportConfig.targetWidth * scale * zoomScale;
  const height = viewportConfig.targetHeight * scale * zoomScale;
  const left = roomAreaOrigin.left + roomPanX;
  const top = roomAreaOrigin.top + roomPanY;
  roomRectangle = { left, top, right: left + width, bottom: top + height, width, height };
}

function clampPan(x, y, z = zoomScale) {
  const maxPanX = viewportConfig.targetWidth * scale * z - viewportConfig.targetWidth * scale;
  const maxPanY = viewportConfig.targetHeight * scale * z - viewportConfig.targetHeight * scale;
  return {
    x: Math.max(-maxPanX, Math.min(0, x)),
    y: Math.max(-maxPanY, Math.min(0, y))
  };
}

function commitZoomAndPan(newZoom, newPanX, newPanY) {
  const zoomChanged = newZoom !== zoomScale;
  zoomScale = newZoom;

  if(zoomChanged) {
    $('#zoom2xButton .tooltip').textContent = `${zoomScale.toFixed(1)}x Zoom`;
    if($('#zoomSlider'))
      $('#zoomSlider').value = Math.round(zoomScale * 10);
    $('body').classList.toggle('zoom2x', zoomScale > 1);
    document.documentElement.style.setProperty('--zoom', zoomScale);
  }

  const clamped = clampPan(newPanX, newPanY, zoomScale);
  roomPanX = clamped.x;
  roomPanY = clamped.y;
  document.documentElement.style.setProperty('--roomPanX', roomPanX + 'px');
  document.documentElement.style.setProperty('--roomPanY', roomPanY + 'px');

  updateRoomRectangleFromState();
  refreshIgnoreZoomWidgets();
}

function setZoomLevel(zoomLevel) {
  commitZoomAndPan(zoomLevel, roomPanX, roomPanY);
}

export function getZoomLevel() {
  return zoomScale;
}

// An element that has more content than fits and scrolls it itself - a writable card text, a label, the
// table of a scoreboard with more rounds than fit - owns the wheel: without this the room zoom swallows
// the event and the overflow can only be reached with the caret keys or the scrollbar.
function scrollableUnderPointer(element) {
  for(let e = element; e && e != document.body; e = e.parentElement)
    if(e.scrollHeight > e.clientHeight && (e.tagName == 'TEXTAREA' || e.isContentEditable || /auto|scroll/.test(getComputedStyle(e).overflowY)))
      return true;
  return false;
}

function resetZoomAndPan() {
  setZoomLevel(1);
  setPan(0, 0);
  $('body').classList.remove('panning');
}

function setPan(x, y) {
  commitZoomAndPan(zoomScale, x, y);
}

function elementIsMovableWidget(el) {
  while(el) {
    if(el.id && el.id.slice(0,2) == 'w_' && el.classList && (el.classList.contains('movable') || el.classList.contains('canvas')) && widgets.has(unescapeID(el.id.slice(2))))
      return true;
    el = el.parentNode;
  }
  return false;
}

// set zoom level and pan so that the given point in the viewport remains at the same position on the screen
function setZoomAroundPoint(newZoomLevel, viewportPixelX, viewportPixelY) {
  if(newZoomLevel === zoomScale) return;

  if(!roomAreaOrigin) {
    const areaRect = $('#roomArea').getBoundingClientRect();
    roomAreaOrigin = { left: areaRect.left, top: areaRect.top };
  }
  const curWidth = viewportConfig.targetWidth * scale * zoomScale;
  const curHeight = viewportConfig.targetHeight * scale * zoomScale;
  const curLeft = roomAreaOrigin.left + roomPanX;
  const curTop = roomAreaOrigin.top + roomPanY;

  const relX = (viewportPixelX - curLeft) / curWidth;
  const relY = (viewportPixelY - curTop) / curHeight;

  const newWidth = viewportConfig.targetWidth * scale * newZoomLevel;
  const newHeight = viewportConfig.targetHeight * scale * newZoomLevel;

  const panX = viewportPixelX - relX * newWidth - roomAreaOrigin.left;
  const panY = viewportPixelY - relY * newHeight - roomAreaOrigin.top;

  commitZoomAndPan(newZoomLevel, panX, panY);
}

// set zoom level and pan so that the center of the visible room area remains at the same position on the screen
function setZoomAroundCenter(newZoomLevel) {
  if(!roomAreaOrigin) {
    const areaRect = $('#roomArea').getBoundingClientRect();
    roomAreaOrigin = { left: areaRect.left, top: areaRect.top };
  }
  const centerX = roomAreaOrigin.left + (viewportConfig.targetWidth * scale) / 2;
  const centerY = roomAreaOrigin.top + (viewportConfig.targetHeight * scale) / 2;
  setZoomAroundPoint(newZoomLevel, centerX, centerY);
}

function refreshIgnoreZoomWidgets() {
  for(const widget of widgetFilter(w => w.get('ignoreZoom'))) {
    widget.updateGeometryCache(true);
    widget.applyCSS({ ignoreZoom: true });
  }
}

onLoad(function() {
  // Zoom functionality with scroll wheel and drag-to-pan
  const zoomLevels = [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2];
  let isDraggingPan = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let panStartX = 0;
  let panStartY = 0;
  const pressedMouseButtons = new Set();
  let isSpacePanModifierActive = false;
  let isSpacePanPointerActive = false;
  let lastWheelZoomTime = 0;
  const minWheelZoomInterval = 40; // milliseconds between zoom events
  let zoomControlsHidden = true;

  function isEditableElement(target) {
    const editableTags = ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'];
    return editableTags.includes(target.tagName) || target.isContentEditable;
  }

  function updateSpacePanClass() {
    document.body.classList.toggle('spacePanActive', isSpacePanModifierActive || isSpacePanPointerActive);
  }

  let pendingPan = null;
  let panRafId = 0;
  function schedulePan(x, y) {
    pendingPan = { x, y };
    if(!panRafId) {
      panRafId = requestAnimationFrame(() => {
        panRafId = 0;
        if(pendingPan) {
          const { x: px, y: py } = pendingPan;
          pendingPan = null;
          setPan(px, py);
        }
      });
    }
  }

  let pendingZoom = null;
  let zoomRafId = 0;
  function scheduleZoomAroundPoint(newZoom, x, y) {
    pendingZoom = { newZoom, x, y };
    if(!zoomRafId) {
      zoomRafId = requestAnimationFrame(() => {
        zoomRafId = 0;
        if(pendingZoom) {
          const { newZoom: z, x: px, y: py } = pendingZoom;
          pendingZoom = null;
          setZoomAroundPoint(z, px, py);
        }
      });
    }
  }

  function stopDraggingPan() {
    isDraggingPan = false;
    document.body.classList.remove('panning');
  }

  function handleSpaceKeyDown(e) {
    if(edit && !overlayActive && !pressedMouseButtons.size && !Object.keys(mouseStatus).length && (e.code === 'Space' || e.key === ' ') && !isEditableElement(e.target)) {
      isSpacePanModifierActive = true;
      updateSpacePanClass();
      e.preventDefault();
    }
  }

  function handleSpaceKeyUp(e) {
    if (e.code === 'Space' || e.key === ' ') {
      isSpacePanModifierActive = false;
      updateSpacePanClass();
      if(edit && isDraggingPan)
        stopDraggingPan();
    }
  }

  function handleWindowBlur() {
    pressedMouseButtons.clear();
    isSpacePanModifierActive = false;
    isSpacePanPointerActive = false;
    updateSpacePanClass();
    if(isDraggingPan)
      stopDraggingPan();
  }

  // Button click toggles zoom controls panel
  on('#zoom2xButton', 'click', function(e){
    zoomControlsHidden = !zoomControlsHidden;
    $('#zoomControls').classList.toggle('hidden', zoomControlsHidden);
  });

  // Slider controls zoom level
  on('#zoomSlider', 'input', function(e) {
    setZoomAroundCenter(parseInt(e.target.value) / 10);
  });

  // Lock button prevents zoom changes
  on('#lockZoomButton', 'click', function(e) {
    zoomLocked = !zoomLocked;
    localStorage.setItem('zoomLocked', zoomLocked);
    $('#lockZoomButton').classList.toggle('locked', zoomLocked);
  });

  // Restore locked state from localStorage
  if(zoomLocked)
    $('#lockZoomButton').classList.add('locked');

  // Scroll wheel zoom with zoom-to-cursor (relative to #room)
  on('#roomArea', 'wheel', function(e){
    if(overlayActive || zoomLocked)
      return; // allow normal wheel behavior when an overlay is active or zoom is locked
    if(scrollableUnderPointer(e.target))
      return; // a card text, a label or a scoreboard scrolls its own overflow instead of zooming the room
    e.preventDefault();

    const now = Date.now();
    if(now - lastWheelZoomTime < minWheelZoomInterval)
      return; // throttle zoom events to prevent excessive zoom speed
    lastWheelZoomTime = now;

    const delta = e.deltaY > 0 ? 0.85 : 1.15;
    const newZoomLevel = Math.max(1, Math.min(10, Math.round(zoomScale * delta * 10) / 10));
    setZoomAroundPoint(newZoomLevel, e.clientX, e.clientY);
  });

  // Page up/down zoom
  on('body', 'keydown', function(e){
    if(e.target.tagName == 'TEXTAREA' || e.target.tagName == 'INPUT' || e.target.isContentEditable)
      return; // paging inside a text field moves the caret, it does not zoom
    if(!overlayActive && !edit && !zoomLocked && (e.key === 'PageUp' || e.key === 'PageDown')) {
      e.preventDefault();
      const currentIndex = zoomLevels.indexOf(zoomScale);
      const newIndex = e.key === 'PageUp' ? Math.min(zoomLevels.length - 1, currentIndex + 1) : Math.max(0, currentIndex - 1);
      setZoomAroundCenter(zoomLevels[newIndex]);
    }
  });

  // Drag to pan functionality (left mouse only)
  on('#roomArea', 'mousedown', function(e){
    const spacePan = edit && isSpacePanModifierActive;
    if(e.button !== 0 || overlayActive)
      return;

    // If Space is held in edit mode, always prevent selection rectangle
    if(spacePan) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      isSpacePanPointerActive = true;
      updateSpacePanClass();

      // If zoomed in, start panning regardless of widget under cursor
      if(zoomScale > 1 && !isDraggingPan) {
        isDraggingPan = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        panStartX = roomPanX;
        panStartY = roomPanY;
        $('body').classList.add('panning');
      }
      return;
    }

    // Normal pan behavior when not in edit/space-pan
    if(zoomScale > 1 && !isDraggingPan && !elementIsMovableWidget(e.target) && !edit) {
      isDraggingPan = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      panStartX = roomPanX;
      panStartY = roomPanY;
      $('body').classList.add('panning');
    }
  });

  // Middle-click toggle zoom (anchor under cursor)
  on('#roomArea', 'mousedown', function(e){
    if(e.button !== 1 || edit || overlayActive || zoomLocked)
      return;

    e.preventDefault();
    e.stopPropagation();
    if(e.stopImmediatePropagation) e.stopImmediatePropagation();

    setZoomAroundPoint(zoomScale === 1 ? 2 : 1, e.clientX, e.clientY);
  });

  // Swallow middle-button mouseup to avoid widget interactions
  on('#roomArea', 'mouseup', function(e){
    if(e.button === 1 && !edit && !overlayActive && !zoomLocked) {
      e.preventDefault();
      e.stopPropagation();
      if(e.stopImmediatePropagation) e.stopImmediatePropagation();
    }
  });

  on('body', 'mousemove', function(e){
    if(isDraggingPan) {
      if(edit && !isSpacePanModifierActive) {
        stopDraggingPan();
        return;
      }
      schedulePan(panStartX + (e.clientX - dragStartX), panStartY + (e.clientY - dragStartY));
    }
  });

  on('body', 'mouseup', function(e){
    if(isDraggingPan)
      stopDraggingPan();
    if(isSpacePanPointerActive) {
      isSpacePanPointerActive = false;
      setTimeout(updateSpacePanClass);
    }
  });

  // Touch: one-finger pan and pinch-to-zoom
  let touchState = {
    isPanning: false,
    startX: 0,
    startY: 0,
    panStartX: 0,
    panStartY: 0,
    // pinch
    isPinching: false,
    startDist: 0,
    startZoom: 1,
    anchorRelX: 0.5,
    anchorRelY: 0.5
  };

  function touchOnMovable(touch) {
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    return elementIsMovableWidget(el);
  }

  on('#roomArea', 'touchstart', function(e){
    // Start panning only when zoomed and not on draggable widget
    // Block if finger is on a movable widget
    if(!edit && !overlayActive && zoomScale > 1 && e.touches.length == 1 && !touchOnMovable(e.touches[0])) {
      touchState.isPanning = true;
      touchState.startX = e.touches[0].clientX;
      touchState.startY = e.touches[0].clientY;
      touchState.panStartX = roomPanX;
      touchState.panStartY = roomPanY;
      $('body').classList.add('panning');
    } else if(!overlayActive && !zoomLocked && e.touches.length == 2 && !touchOnMovable(e.touches[0]) && !touchOnMovable(e.touches[1])) {
      touchState.isPanning = false;
      touchState.isPinching = true;
      touchState.startZoom = zoomScale;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchState.startDist = Math.hypot(dx, dy);
      // Anchor: midpoint relative to room
      const roomRect = $('#topSurface').getBoundingClientRect();
      const midX = (e.touches[0].clientX + e.touches[1].clientX)/2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY)/2;
      touchState.anchorRelX = (midX - roomRect.left) / roomRect.width;
      touchState.anchorRelY = (midY - roomRect.top) / roomRect.height;
    }
  });

  on('#roomArea', 'touchmove', function(e){
    if(touchState.isPanning && e.touches.length == 1) {
      e.preventDefault();
      schedulePan(touchState.panStartX + (e.touches[0].clientX - touchState.startX), touchState.panStartY + (e.touches[0].clientY - touchState.startY));
    } else if(touchState.isPinching && !zoomLocked && e.touches.length == 2) {
      e.preventDefault();
      const dist = Math.hypot((e.touches[0].clientX - e.touches[1].clientX), (e.touches[0].clientY - e.touches[1].clientY));
      if(touchState.startDist <= 0)
        return;
      scheduleZoomAroundPoint(Math.max(1, Math.min(10, Math.round((touchState.startZoom * (dist / touchState.startDist)) * 10) / 10)), (e.touches[0].clientX + e.touches[1].clientX)/2, (e.touches[0].clientY + e.touches[1].clientY)/2);
    }
  });

  on('#roomArea', 'touchend', function(e){
    if(e.touches.length == 0) {
      touchState.isPanning = false;
      touchState.isPinching = false;
      $('body').classList.remove('panning');
    }
  });

  on('body', 'mouseleave', function(e){
    if(isDraggingPan) {
      isDraggingPan = false;
      $('body').classList.remove('panning');
    }
  });

  window.addEventListener('keydown', handleSpaceKeyDown);
  window.addEventListener('keyup', handleSpaceKeyUp);
  window.addEventListener('mousedown', e => pressedMouseButtons.add(e.button), true);
  window.addEventListener('mouseup', e => pressedMouseButtons.delete(e.button), true);
  window.addEventListener('blur', handleWindowBlur);
});

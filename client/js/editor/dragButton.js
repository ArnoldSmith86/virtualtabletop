class DragButton extends ToolbarButton {
  async dragStart() {
  }

  async dragMove(dx, dy, dxViewport, dyViewport) {
  }

  async dragEnd() {
  }

  async mousedown(name, e) {
    $('body').classList.add('dragToolbarDragging');

    this.mousedownEvent = eventCoords(name, e);
    this.mousedownRect = this.domElement.parentElement.getBoundingClientRect();
    draggingDragButton = this;

    batchStart();
    setDeltaCause(`${getPlayerDetails().playerName} used "${this.name}" in editor`);
    this.setFeedback(await this.dragStart());
    batchEnd();
  }

  async mousemove(name, e) {
    // Ignore duplicate mouse/touch events forwarded by selection.js while Pointer Events own the drag
    if(this.activePointerId != null && name !== 'pointermove')
      return;
    const coords = eventCoords(name, e);

    const dx = coords.clientX - this.mousedownEvent.clientX;
    const dy = coords.clientY - this.mousedownEvent.clientY;

    batchStart();
    setDeltaCause(`${getPlayerDetails().playerName} used "${this.name}" in editor`);
    this.setFeedback(await this.dragMove(dx / getScale(), dy / getScale(), dx, dy));
    batchEnd();

    // Read bounds before writing styles to avoid interleaved layout thrashing
    const toolbar = this.domElement.parentElement;
    const available = getAvailableRoomRectangle();
    const toolbarRect = toolbar.getBoundingClientRect();
    const feedbackRect = $('#editorDragToolbarFeedback').getBoundingClientRect();

    const desiredTop = this.mousedownRect.top + dy;
    const desiredRight = window.innerWidth - this.mousedownRect.right - dx;

    // Calculate bottom boundary, considering feedback height if displayed
    const maxBottom = available.bottom - feedbackRect.height;

    // Constrain top position within available area
    const newTop = Math.max(available.top, Math.min(maxBottom - toolbarRect.height - 1, desiredTop));

    // Constrain right position to ensure left edge is within bounds
    const maxRight = available.right;
    const minRight = available.left + toolbarRect.width;
    const newRight = Math.max(window.innerWidth - maxRight, Math.min(window.innerWidth - minRight, desiredRight));

    toolbar.style.top = newTop + 'px';
    toolbar.style.right = newRight + 'px';
  }

  async mouseup(name, e) {
    if(this.activePointerId != null && name !== 'pointerup' && name !== 'pointercancel')
      return;
    $('body').classList.remove('dragToolbarDragging');

    draggingDragButton = null;

    batchStart();
    setDeltaCause(`${getPlayerDetails().playerName} used "${this.name}" in editor`);
    await this.dragEnd();
    batchEnd();
  }

  render(target) {
    super.render(target);

    this.activePointerId = null;
    this.domElement.addEventListener('pointerdown', e => {
      if(this.dragAbort)
        this.dragAbort.abort();
      const pointerId = e.pointerId;
      this.activePointerId = pointerId ?? null;
      if(pointerId !== undefined && this.domElement.setPointerCapture) {
        try { this.domElement.setPointerCapture(pointerId); } catch(err) {}
      }
      this.dragAbort = new AbortController();
      const { signal } = this.dragAbort;
      const cleanup = () => {
        if(this.dragAbort) {
          this.dragAbort.abort();
          this.dragAbort = null;
        }
        if(pointerId !== undefined && this.domElement.releasePointerCapture && this.domElement.hasPointerCapture?.(pointerId)) {
          try { this.domElement.releasePointerCapture(pointerId); } catch(err) {}
        }
        this.activePointerId = null;
      };
      this.domElement.addEventListener('pointermove', ev => {
        if(pointerId !== undefined && ev.pointerId !== pointerId)
          return;
        this.mousemove('pointermove', ev);
      }, { signal });
      const end = ev => {
        if(pointerId !== undefined && ev.pointerId !== pointerId)
          return;
        const type = ev.type;
        this.mouseup(type, ev);
        cleanup();
      };
      this.domElement.addEventListener('pointerup', end, { signal });
      this.domElement.addEventListener('pointercancel', end, { signal });
      this.mousedown('pointerdown', e);
    });
  }

  setFeedback(html) {
    $('#editorDragToolbarFeedback').innerHTML = html;
    $('#editorDragToolbarFeedback').classList.toggle('active', html || false);
  }
}

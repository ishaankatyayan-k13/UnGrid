(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SheetlessDeckCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Central ref-counted busy lock.
   * Ensures the Deck never auto-hides while menus, modals, inputs, drags,
   * focus, or async tasks (export, upload, formula run, calling) are active.
   */
  function createBusyLock({
    safetyTimeoutMs = 45000,
    devLog = false,
    onChange = null,
    onIdle = null
  } = {}) {
    const locks = new Map();
    let seq = 0;

    function notify() {
      if (typeof onChange === 'function') {
        onChange({
          count: locks.size,
          locked: locks.size > 0,
          busy: hasTaskLock(),
          reasons: reasons()
        });
      }
    }

    function hasTaskLock() {
      for (const entry of locks.values()) {
        if (entry.kind === 'task') return true;
      }
      return false;
    }

    function reasons() {
      return Array.from(locks.values(), e => e.reason);
    }

    function unlock(id) {
      const entry = locks.get(id);
      if (!entry) return false;
      if (entry.timer) clearTimeout(entry.timer);
      locks.delete(id);
      notify();
      if (locks.size === 0 && typeof onIdle === 'function') {
        onIdle();
      }
      return true;
    }

    function lock(id, opts = {}) {
      const key = String(id || ('lock-' + (++seq)));
      const existing = locks.get(key);
      if (existing?.timer) clearTimeout(existing.timer);

      const reason = String(opts.reason || key);
      const kind = opts.kind === 'task' ? 'task' : 'ui';
      const timeoutMs = opts.timeout === false ? 0 : (opts.timeoutMs ?? safetyTimeoutMs);

      let timer = null;
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (locks.has(key)) {
            if (devLog && typeof console !== 'undefined') {
              console.warn('[DeckLock] Stuck lock auto-released after ' + timeoutMs + 'ms:', reason);
            }
            unlock(key);
          }
        }, timeoutMs);
      }

      locks.set(key, { id: key, reason, kind, since: Date.now(), timer });
      notify();
      return () => unlock(key);
    }

    function acquire(reason, opts = {}) {
      const uniqueId = String(reason || 'task') + '#' + (++seq);
      return lock(uniqueId, { ...opts, reason: String(reason || uniqueId) });
    }

    async function withLock(reason, fn, opts = {}) {
      const release = acquire(reason, { kind: 'task', ...opts });
      try {
        return await fn();
      } finally {
        release();
      }
    }

    function clearAll() {
      for (const entry of locks.values()) {
        if (entry.timer) clearTimeout(entry.timer);
      }
      const had = locks.size > 0;
      locks.clear();
      notify();
      if (had && typeof onIdle === 'function') onIdle();
    }

    return {
      lock,
      unlock,
      acquire,
      withLock,
      clearAll,
      isLocked: () => locks.size > 0,
      hasTaskLock,
      count: () => locks.size,
      reasons
    };
  }

  /**
   * Pure finite-state reducer for the Deck.
   * States: 'collapsed' | 'revealed' | 'expanded' | 'pinned'
   */
  function createDeckStore({
    initialBehavior = 'auto',
    initialPinned = false,
    onStateChange = null
  } = {}) {
    const validBehavior = b => (b === 'always' || b === 'compact' || b === 'auto') ? b : 'auto';
    const behavior0 = validBehavior(initialBehavior);
    const pinned0 = Boolean(initialPinned);

    let model = {
      state: (pinned0 || behavior0 === 'always') ? 'pinned' : 'collapsed',
      activeTopic: null,
      pinned: pinned0,
      behavior: behavior0,
      locked: false,
      busy: false
    };

    function nextFor(cur, action) {
      const effectivePinned = cur.pinned || cur.behavior === 'always';
      switch (action.type) {
        case 'REVEAL': {
          if (effectivePinned) return { ...cur, state: 'pinned' };
          if (cur.state === 'expanded') return cur;
          return { ...cur, state: 'revealed' };
        }
        case 'OPEN_TOPIC': {
          const topic = action.topic || null;
          if (!topic) return cur;
          return {
            ...cur,
            activeTopic: topic,
            state: effectivePinned ? 'pinned' : 'expanded'
          };
        }
        case 'CLOSE_TOPIC': {
          if (!cur.activeTopic) return cur;
          return {
            ...cur,
            activeTopic: null,
            state: effectivePinned ? 'pinned' : 'revealed'
          };
        }
        case 'COLLAPSE': {
          if (effectivePinned || cur.locked) return cur;
          return {
            ...cur,
            activeTopic: null,
            state: 'collapsed'
          };
        }
        case 'ESCAPE': {
          if (cur.activeTopic) {
            return {
              ...cur,
              activeTopic: null,
              state: effectivePinned ? 'pinned' : 'revealed'
            };
          }
          if (!effectivePinned && !cur.locked && cur.state === 'revealed') {
            return { ...cur, state: 'collapsed' };
          }
          return cur;
        }
        case 'SET_PIN':
        case 'TOGGLE_PIN': {
          const pinned = action.type === 'SET_PIN' ? Boolean(action.pinned) : !cur.pinned;
          const stayPinned = pinned || cur.behavior === 'always';
          return {
            ...cur,
            pinned,
            state: stayPinned ? 'pinned' : (cur.activeTopic ? 'expanded' : 'revealed')
          };
        }
        case 'SET_BEHAVIOR': {
          const behavior = validBehavior(action.behavior);
          const stayPinned = cur.pinned || behavior === 'always';
          let state = cur.state;
          if (stayPinned) state = 'pinned';
          else if (cur.state === 'pinned') state = cur.activeTopic ? 'expanded' : (cur.locked ? 'revealed' : 'collapsed');
          return { ...cur, behavior, state };
        }
        case 'LOCK_CHANGE': {
          return {
            ...cur,
            locked: Boolean(action.locked),
            busy: Boolean(action.busy)
          };
        }
        default:
          return cur;
      }
    }

    function dispatch(action) {
      const prev = model;
      const next = nextFor(prev, action);
      model = next;
      if (prev !== next && typeof onStateChange === 'function') {
        onStateChange(next, prev, action);
      }
      return next;
    }

    return {
      getState: () => ({ ...model }),
      dispatch
    };
  }

  /**
   * 2D safe-triangle geometry helper (prevents accidental collapse/topic switch
   * when moving diagonally from a top topic down toward its ribbon panel).
   */
  function cross(ax, ay, bx, by, cx, cy) {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  }

  function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
    const d1 = cross(px, py, ax, ay, bx, by);
    const d2 = cross(px, py, bx, by, cx, cy);
    const d3 = cross(px, py, cx, cy, ax, ay);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  }

  function isInsideSafeCorridor(prevPoint, currPoint, targetRect, padding = 16) {
    if (!prevPoint || !currPoint || !targetRect) return false;
    if (currPoint.y < prevPoint.y) return false;
    const left = targetRect.left - padding;
    const right = targetRect.right + padding;
    const top = targetRect.top;
    // Triangle from previous cursor location to top-left and top-right corners of ribbon
    return pointInTriangle(currPoint.x, currPoint.y, prevPoint.x, prevPoint.y, left, top, right, top);
  }

  /**
   * Shared rAF-throttled edge hover controller for top Deck and left/right/bottom panels.
   */
  function createEdgeDetector({
    edge = 'top', // 'top' | 'left' | 'right' | 'bottom'
    hotSize = 10,
    proximitySize = 36,
    intentDelayMs = 100,
    graceDelayMs = 520,
    isInsideSurface = () => false,
    isLocked = () => false,
    isSafeCorridor = () => false,
    onReveal = () => {},
    onHide = () => {},
    onProximity = () => {}
  } = {}) {
    let rafId = 0;
    let lastEvent = null;
    let prevPoint = null;
    let intentTimer = 0;
    let graceTimer = 0;
    let insideSurface = false;
    let revealed = false;
    let destroyed = false;

    function clearTimers() {
      clearTimeout(intentTimer);
      clearTimeout(graceTimer);
      intentTimer = 0;
      graceTimer = 0;
    }

    function inHotZone(x, y, vw, vh) {
      if (edge === 'top') return y >= 0 && y <= hotSize;
      if (edge === 'left') return x >= 0 && x <= hotSize;
      if (edge === 'right') return x >= vw - hotSize && x <= vw;
      if (edge === 'bottom') return y >= vh - hotSize && y <= vh;
      return false;
    }

    function inProximityZone(x, y, vw, vh) {
      if (edge === 'top') return y >= 0 && y <= proximitySize;
      if (edge === 'left') return x >= 0 && x <= proximitySize;
      if (edge === 'right') return x >= vw - proximitySize && x <= vw;
      if (edge === 'bottom') return y >= vh - proximitySize && y <= vh;
      return false;
    }

    function scheduleReveal() {
      clearTimeout(graceTimer);
      graceTimer = 0;
      if (revealed || intentTimer) return;
      intentTimer = setTimeout(() => {
        intentTimer = 0;
        revealed = true;
        onReveal();
      }, intentDelayMs);
    }

    function scheduleHide(delay = graceDelayMs) {
      clearTimeout(intentTimer);
      intentTimer = 0;
      if (!revealed || graceTimer || isLocked()) return;
      graceTimer = setTimeout(() => {
        graceTimer = 0;
        if (!insideSurface && !isLocked()) {
          revealed = false;
          onHide();
        }
      }, delay);
    }

    function processPoint(e) {
      if (destroyed) return;
      const x = e.clientX;
      const y = e.clientY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const curr = { x, y };

      const near = inProximityZone(x, y, vw, vh);
      onProximity(near);

      const over = isInsideSurface(e.target, x, y);
      insideSurface = over || inHotZone(x, y, vw, vh);

      if (insideSurface) {
        scheduleReveal();
      } else if (revealed) {
        if (isSafeCorridor(prevPoint, curr)) {
          clearTimeout(graceTimer);
          graceTimer = 0;
        } else {
          scheduleHide(graceDelayMs);
        }
      } else {
        clearTimeout(intentTimer);
        intentTimer = 0;
      }
      prevPoint = curr;
    }

    function onPointerMove(e) {
      if (e.pointerType === 'touch') return;
      if (intentTimer && !inHotZone(e.clientX, e.clientY, window.innerWidth, window.innerHeight)) {
        clearTimeout(intentTimer);
        intentTimer = 0;
      }
      lastEvent = e;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (lastEvent) processPoint(lastEvent);
      });
    }

    function onPointerLeaveWindow(e) {
      if (e.relatedTarget !== null && e.target !== document && e.target !== document.documentElement) return;
      insideSurface = false;
      onProximity(false);
      scheduleHide(graceDelayMs);
    }

    function onWindowBlur() {
      insideSurface = false;
      onProximity(false);
      if (!isLocked()) scheduleHide(graceDelayMs);
    }

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeaveWindow, { passive: true });
    window.addEventListener('blur', onWindowBlur);

    return {
      syncState(isOpen) {
        revealed = Boolean(isOpen);
      },
      notifyIdle() {
        if (!insideSurface && revealed && !isLocked()) {
          scheduleHide(graceDelayMs);
        }
      },
      cancelHide() {
        clearTimeout(graceTimer);
        graceTimer = 0;
      },
      cancelReveal() {
        clearTimeout(intentTimer);
        intentTimer = 0;
        revealed = false;
      },
      destroy() {
        destroyed = true;
        clearTimers();
        if (rafId) cancelAnimationFrame(rafId);
        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerleave', onPointerLeaveWindow);
        window.removeEventListener('blur', onWindowBlur);
      }
    };
  }

  return {
    createBusyLock,
    createDeckStore,
    isInsideSafeCorridor,
    createEdgeDetector
  };
});

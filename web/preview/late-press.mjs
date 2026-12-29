// A press that comes while the screen still shows the text before an edit. The gate of the frame
// drops its events, as their place belongs to the old screen. The place is tried again once the
// new screen is there, and only when the same text or object is still under the pointer.
const LIMIT = 1500;
const STEP = 16;

/**
 * `seen` tells what is under a place of the window, `ready` whether the screen and the input have
 * settled, and `place` does what the press would have done.
 */
export function createLatePress({ ready, seen, place, lost, wait, now = () => Date.now() }) {
  let hover = null,
    held = null;
  const near = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) < 5;
  const attempt = (own) => {
    if (held !== own) return;
    if (!ready()) {
      if (now() - own.since < LIMIT) wait(() => attempt(own), STEP);
      else held = null;
      return;
    }
    held = null;
    if (own.seen !== null && seen(own) !== own.seen) lost();
    else place(own);
  };
  return {
    /** The pointer rests over a screen that is up to date. */
    hover(event, what) {
      hover = { clientX: event.clientX, clientY: event.clientY, what };
    },
    /** False for a press that has to be made again. */
    press(event, selection = null) {
      held = null;
      if (
        event.isPrimary === false ||
        event.button !== 0 ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return false;
      const own = {
        clientX: event.clientX,
        clientY: event.clientY,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        trusted: event.isTrusted === true,
        selection,
        seen: !selection && hover && near(hover, event) ? hover.what : null,
        since: now(),
      };
      held = own;
      wait(() => attempt(own), 0);
      return true;
    },
    // Only a press on current text may turn into a drag. A blocked press stays a click.
    selection(pointerId) {
      return held?.pointerId === pointerId ? held?.selection : null;
    },
    /** Something else has been done meanwhile. */
    cancel() {
      held = null;
    },
    pending: () => held !== null,
  };
}

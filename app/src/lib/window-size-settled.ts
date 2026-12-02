/**
 * Resolves once the window has stopped resizing: no resize event for a
 * short while (or none at all, when its size didn't change), so the size
 * read next is the final one rather than a step on the way.
 */
export function windowSizeSettled(quietMs = 200, maxMs = 1500) {
  return new Promise<void>(resolve => {
    let quiet = window.setTimeout(done, quietMs)
    const limit = window.setTimeout(done, maxMs)
    function onResize() {
      window.clearTimeout(quiet)
      quiet = window.setTimeout(done, quietMs)
    }
    function done() {
      window.removeEventListener('resize', onResize)
      window.clearTimeout(quiet)
      window.clearTimeout(limit)
      resolve()
    }
    window.addEventListener('resize', onResize)
  })
}

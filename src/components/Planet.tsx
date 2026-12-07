/**
 * Where the planet hangs. The planet itself is painted by the sky (Sky.tsx), in the sky's own dots, inside the
 * disc this box marks out: nine tenths of its width. Where the sky cannot be painted, the stylesheet shows a plain
 * disc in the voice's colour here instead.
 */
export function Planet() {
  return <div className="planet-canvas" aria-hidden="true" />;
}

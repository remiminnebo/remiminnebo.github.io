/**
 * The wordmark: one heavy lowercase word cut into the planet.
 * The letters blend by `difference`, so they show the marble inverted
 * and change as it turns. The dot is a second, tiny planet in the tone
 * accent; it breathes while the oracle thinks.
 */
export function Wordmark({ excited = false }: { excited?: boolean }) {
  return (
    <header className="hero-type">
      <h1 className="wordmark" aria-label="minnebo.ai">
        <span className="wm-word" aria-hidden="true">minnebo</span>
        <span className={`wm-dot ${excited ? 'is-live' : ''}`} aria-hidden="true" />
        <span className="wm-word" aria-hidden="true">ai</span>
      </h1>
    </header>
  );
}

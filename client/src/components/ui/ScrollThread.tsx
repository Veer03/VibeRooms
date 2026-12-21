import { useEffect, useState } from 'react';

/**
 * A thin scroll thread that quietly nuzzles the story below. It draws itself
 * on load, then retracts once the visitor starts scrolling.
 */
export default function ScrollThread() {
  const [retracted, setRetracted] = useState(false);

  useEffect(() => {
    function onScroll() {
      setRetracted(window.scrollY > 28);
    }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className={`scroll-thread ${retracted ? 'is-retracted' : ''}`}>
      <span className="scroll-thread__label">Scroll — see how it feels</span>
      <a href="#story" aria-label="Scroll to the story" className="scroll-thread__line">
        <span className="scroll-thread__rail" aria-hidden="true" />
        <span className="scroll-thread__dot" aria-hidden="true" />
      </a>
    </div>
  );
}

type Area = 'story' | 'together' | 'rooms' | 'how' | 'closing' | 'lobby' | 'legal';

/**
 * Layered section lighting: soft lamp pools, a diagonal light shaft, faint
 * oversized vinyl grooves and sound arcs, and a sparse halftone dot field.
 * Sits behind its section's content; varies by palette and placement.
 */
export default function SectionBackdrop({
  area,
  className = '',
}: {
  area: Area;
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={`vr-stage-light vr-stage-light--${area} ${className}`}>
      <span className="vr-stage-light__wash" />
      <span className="vr-stage-light__beam" />
      <span className="vr-stage-light__dotfield" />
      <span className="vr-stage-light__grooves" />
      <span className="vr-stage-light__arcs" />
    </div>
  );
}

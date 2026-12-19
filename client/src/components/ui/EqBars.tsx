type Props = {
  playing?: boolean;
  bars?: number;
  className?: string;
};

export default function EqBars({ playing = true, bars = 4, className = '' }: Props) {
  return (
    <span className={`eq ${className}`} data-paused={!playing} aria-hidden="true">
      {Array.from({ length: bars }, (_, index) => (
        <span
          key={index}
          style={{
            animationDuration: `${0.72 + (index % 3) * 0.18}s`,
          }}
        />
      ))}
    </span>
  );
}

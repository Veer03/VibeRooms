import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import Icon from './Icon';

type Props = {
  onConfirm: () => void;
  durationMs?: number;
  disabled?: boolean;
};

/**
 * A destructive action that only fires after a deliberate press-and-hold.
 * The red fill sweeps across like a loading bar; releasing, pointer-cancel,
 * blur, or Escape cancels it. Space/Enter can also be held for keyboard users.
 */
export default function HoldToDeleteButton({
  onConfirm,
  durationMs = 1200,
  disabled = false,
}: Props) {
  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;
  const hintId = useId();

  const cancel = useCallback(() => {
    holdingRef.current = false;
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    setHolding(false);
  }, []);

  useEffect(
    () => () => {
      holdingRef.current = false;
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!holding) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
    function onWindowBlur() {
      cancel();
    }
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [holding, cancel]);

  function start() {
    if (disabled || holdingRef.current) return;
    holdingRef.current = true;
    setHolding(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = undefined;
      if (!holdingRef.current) return;
      holdingRef.current = false;
      setHolding(false);
      onConfirmRef.current();
    }, durationMs);
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    start();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat) return;
    event.preventDefault();
    start();
  }

  function onKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    cancel();
  }

  const style = { '--hold-duration': `${durationMs}ms` } as CSSProperties;

  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hintId}
        data-holding={holding ? 'true' : 'false'}
        className={`hold-delete ${holding ? 'is-holding' : ''}`}
        style={style}
        onPointerDown={onPointerDown}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={cancel}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="hold-delete__fill" aria-hidden="true" />
        <span className="hold-delete__label">
          <Icon name="trash" size={16} />
          <span>{holding ? 'Keep holding to delete…' : 'Hold to delete room'}</span>
        </span>
      </button>
      <p id={hintId} className="mt-2 text-[0.74rem] leading-relaxed text-muted">
        Press and hold for {Math.round(durationMs / 100) / 10}s. Release, blur, or press Escape to
        cancel.
      </p>
    </div>
  );
}

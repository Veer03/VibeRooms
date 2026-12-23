import { useEffect, useRef } from 'react';

type Props = {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
};

/** Binds a MediaStream to a video element without ever playing its audio. */
export default function MediaVideo({ stream, muted = true, mirror = false, className = '' }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    if (stream) {
      const attempt = video.play?.();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {});
    }
    return () => {
      if (video.srcObject === stream) video.srcObject = null;
    };
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={`${mirror ? 'media-video--mirror ' : ''}${className}`}
    />
  );
}

import { useEffect, useRef } from 'react';

type Props = {
  id: string;
  stream: MediaStream;
  registerMedia: (id: string, element: HTMLMediaElement | null) => void;
};

/** Hidden audio element that plays one remote voice or screen-audio stream. */
export default function MediaAudioSink({ id, stream, registerMedia }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.srcObject !== stream) audio.srcObject = stream;
    registerMedia(id, audio);
    return () => {
      registerMedia(id, null);
      if (audio.srcObject === stream) audio.srcObject = null;
    };
  }, [id, stream, registerMedia]);

  return (
    <audio ref={audioRef} data-media-sink={id} autoPlay playsInline className="hidden" />
  );
}

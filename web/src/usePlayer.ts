import { useCallback, useEffect, useRef, useState } from 'react';

type Track = { source: AudioBufferSourceNode; volume: GainNode };

const FADE_S = 0.6;
/** Effects sound a little different every time, as they do in the game. */
const VARIETY = 0.06;

/** Plays one thing at a time: an effect once, or the layers of music together in a loop. */
export function usePlayer() {
  const context = useRef<AudioContext | null>(null);
  const tracks = useRef<Track[]>([]);
  /** Goes up with every press, so a slow download can't start after something newer. */
  const turn = useRef(0);
  const [playing, setPlaying] = useState<string | null>(null);

  const stop = useCallback(() => {
    turn.current++;
    for (const { source } of tracks.current) source.stop();
    tracks.current = [];
    setPlaying(null);
  }, []);

  useEffect(
    () => () => {
      turn.current++;
      void context.current?.close();
      // Another visit needs a new one, because a closed one stays silent.
      context.current = null;
      tracks.current = [];
    },
    [],
  );

  /** `volumes` says for music which layers are on. Without it, the sound plays once. */
  const play = async (name: string, links: string[], volumes?: number[]) => {
    stop();
    const mine = turn.current;
    context.current ??= new AudioContext();
    const out = context.current;
    setPlaying(name);
    try {
      const buffers = await Promise.all(
        links.map(async (link) => {
          const response = await fetch(link);
          if (!response.ok) throw new Error('This sound is missing.');
          return out.decodeAudioData(await response.arrayBuffer());
        }),
      );
      if (mine !== turn.current) return;
      const start = out.currentTime + 0.02;
      tracks.current = buffers.map((buffer, i) => {
        const source = out.createBufferSource();
        const volume = out.createGain();
        source.buffer = buffer;
        source.loop = volumes !== undefined;
        if (!volumes) source.playbackRate.value = 1 + (Math.random() - 0.5) * 2 * VARIETY;
        volume.gain.value = volumes?.[i] ?? 1;
        source.connect(volume).connect(out.destination);
        source.start(start);
        return { source, volume };
      });
      if (!volumes) tracks.current[0]!.source.addEventListener('ended', () => mine === turn.current && setPlaying(null));
    } catch (error) {
      if (mine === turn.current) setPlaying(null);
      throw new Error('This sound can’t be played. Ask the Sound Designer to make it again.', { cause: error });
    }
  };

  const setVolume = (layer: number, volume: number) => {
    const out = context.current;
    const track = tracks.current[layer];
    if (out && track) track.volume.gain.setTargetAtTime(volume, out.currentTime, FADE_S / 3);
  };

  return { playing, play, stop, setVolume };
}

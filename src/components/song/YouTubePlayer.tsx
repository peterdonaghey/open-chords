import { useEffect, useRef, useState } from 'react';
import './YouTubePlayer.css';

// Minimal typings for the YouTube IFrame API (loaded on demand)
interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  destroy: () => void;
  getPlayerState?: () => number;
}

declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<void> | null = null;

function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (!apiPromise) {
    apiPromise = new Promise<void>((resolve) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve();
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    });
  }
  return apiPromise;
}

interface YouTubePlayerProps {
  videoId: string;
  title?: string;
}

/**
 * Mini YouTube player docked to the bottom of the song view.
 * Nothing is loaded from YouTube until the user presses play.
 */
export default function YouTubePlayer({ videoId, title }: YouTubePlayerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [started, setStarted] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // Tear down the player when leaving the page or changing song
  useEffect(() => {
    return () => {
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, [videoId]);

  const startPlayback = async () => {
    if (playerRef.current || !mountRef.current) return;
    await loadYouTubeApi();
    const host = document.createElement('div');
    mountRef.current.appendChild(host);
    const player = new window.YT!.Player(host, {
      videoId,
      width: '100%',
      height: '100%',
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: (e: { target: YTPlayer }) => {
          e.target.playVideo();
        },
        onStateChange: (e: { data: number }) => {
          setPlaying(e.data === 1 || e.data === 3);
        },
      },
    });
    playerRef.current = player;
    setStarted(true);
  };

  const handlePlayPause = () => {
    const p = playerRef.current;
    if (!p) {
      setExpanded(true);
      void startPlayback();
      return;
    }
    if (playing) {
      p.pauseVideo();
    } else {
      p.playVideo();
    }
  };

  const handleClose = () => {
    try {
      playerRef.current?.destroy();
    } catch {
      // ignore
    }
    playerRef.current = null;
    if (mountRef.current) mountRef.current.innerHTML = '';
    setStarted(false);
    setPlaying(false);
  };

  if (!online) return null;

  return (
    <div className="yt-mini-player" role="region" aria-label="Song audio player">
      <div
        className={`yt-mini-video${expanded ? '' : ' collapsed'}${started ? '' : ' unstarted'}`}
        aria-hidden={!expanded}
      >
        <div className="yt-mini-frame" ref={mountRef} />
      </div>
      <div className="yt-mini-bar">
        <button
          type="button"
          className="yt-mini-play"
          onClick={handlePlayPause}
          aria-label={playing ? 'Pause' : 'Play on YouTube'}
          title={playing ? 'Pause' : 'Play on YouTube'}
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <div className="yt-mini-label">
          <span className="yt-mini-title">{title || 'Song'}</span>
          <span className="yt-mini-sub">YouTube</span>
        </div>
        {started && (
          <button
            type="button"
            className="yt-mini-icon"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Minimise video' : 'Show video'}
            title={expanded ? 'Minimise video' : 'Show video'}
          >
            {expanded ? '⌄' : '⌃'}
          </button>
        )}
        {started && (
          <button
            type="button"
            className="yt-mini-icon"
            onClick={handleClose}
            aria-label="Close player"
            title="Close player"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}

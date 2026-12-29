import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import UnifiedNavBar from '../../components/layout/UnifiedNavBar';
import SongViewer from '../../components/song/SongViewer';
import YouTubePlayer from '../../components/song/YouTubePlayer';
import SongRecordings from '../../components/song/SongRecordings';
import AddToCollectionModal from '../../components/collections/AddToCollectionModal';
import { getSong } from '../../services/storage';
import { transposeSong } from '../../services/transposer';
import type { Song } from '../../types/song';

const PLAYER_VISIBLE_KEY = 'open-chords:player-visible';
const AUTOSCROLL_SPEED_KEY = 'open-chords:autoscroll-speed';
const AUTOSCROLL_DEFAULT_SPEED = 25; // px/s
const AUTOSCROLL_MIN_SPEED = 1;      // px/s — slow enough to read along
const AUTOSCROLL_STEP = 5;           // px/s per tap of − or +

/**
 * View Song Page - View and transpose a song (PUBLIC)
 */
export default function ViewSongPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { isOnline } = useOffline();
  const [song, setSong] = useState<Song | null>(null);
  const [transposedContent, setTransposedContent] = useState('');
  const [currentTranspose, setCurrentTranspose] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDoubleColumn, setIsDoubleColumn] = useState(false);
  const [isNavVisible, setIsNavVisible] = useState(false);
  const [hasDropdownOpen, setHasDropdownOpen] = useState(false);
  const [isAtTop, setIsAtTop] = useState(true);
  const [navActuallyVisible, setNavActuallyVisible] = useState(true);
  const [showCollectionModal, setShowCollectionModal] = useState(false);
  const [playerVisible, setPlayerVisible] = useState(() => {
    try {
      return localStorage.getItem(PLAYER_VISIBLE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const navHideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Tapping/clicking the song (touch screens don't fire mousemove) brings the
  // toolbar back for a few seconds so Library, transpose and edit stay reachable.
  const revealNavTemporarily = () => {
    setIsNavVisible(true);
    if (navHideTimer.current) clearTimeout(navHideTimer.current);
    navHideTimer.current = setTimeout(() => {
      if (!hasDropdownOpen) setIsNavVisible(false);
    }, 3000);
  };

  useEffect(() => () => {
    if (navHideTimer.current) clearTimeout(navHideTimer.current);
  }, []);
  const [autoScroll, setAutoScroll] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState(() => {
    try {
      const raw = Number(localStorage.getItem(AUTOSCROLL_SPEED_KEY));
      return Number.isFinite(raw) && raw >= AUTOSCROLL_MIN_SPEED ? raw : AUTOSCROLL_DEFAULT_SPEED;
    } catch {
      return AUTOSCROLL_DEFAULT_SPEED;
    }
  });
  const autoScrollAcc = useRef(0);

  const changeSpeed = (delta: number) => {
    setScrollSpeed((prev) => {
      // Below 5 px/s the − button drops straight to the 1 px/s floor, and +
      // snaps back onto the 5 px/s grid. Above that there is no upper limit.
      let next: number;
      if (delta < 0) {
        next = prev <= AUTOSCROLL_STEP ? AUTOSCROLL_MIN_SPEED : Math.max(AUTOSCROLL_MIN_SPEED, prev - AUTOSCROLL_STEP);
      } else {
        next = prev < AUTOSCROLL_STEP ? AUTOSCROLL_STEP : prev + AUTOSCROLL_STEP;
      }
      try {
        localStorage.setItem(AUTOSCROLL_SPEED_KEY, String(next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  const togglePlayer = () => {
    setPlayerVisible((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(PLAYER_VISIBLE_KEY, String(next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  const hasPlayer = Boolean(song?.youtubeId) && isOnline;

  // Auto-scroll: gently advances the song view while playing
  useEffect(() => {
    if (!autoScroll || isDoubleColumn) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    let raf = 0;
    let last = performance.now();
    const pxPerSec = scrollSpeed;
    const step = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      autoScrollAcc.current += pxPerSec * dt;
      const delta = Math.floor(autoScrollAcc.current);
      if (delta > 0) {
        autoScrollAcc.current -= delta;
        el.scrollTop += delta;
      }
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
        setAutoScroll(false);
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [autoScroll, scrollSpeed, isDoubleColumn]);

  useEffect(() => {
    setAutoScroll(false);
  }, [song?.id]);

  useEffect(() => {
    if (isDoubleColumn) setAutoScroll(false);
  }, [isDoubleColumn]);

  useEffect(() => {
    if (isDoubleColumn) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    const checkScroll = () => {
      setIsAtTop(el.scrollTop < 80);
    };
    checkScroll();
    el.addEventListener('scroll', checkScroll);
    return () => el.removeEventListener('scroll', checkScroll);
  }, [isDoubleColumn, song]);

  useEffect(() => {
    let hideTimeout: ReturnType<typeof setTimeout> | undefined;

    const handleMouseMove = (e: MouseEvent) => {
      if (hasDropdownOpen) {
        setIsNavVisible(true);
        return;
      }

      if (e.clientY < 100) {
        setIsNavVisible(true);

        if (hideTimeout) {
          clearTimeout(hideTimeout);
        }

        hideTimeout = setTimeout(() => {
          if (!hasDropdownOpen) {
            setIsNavVisible(false);
          }
        }, 3000);
      } else if (e.clientY > 100) {
        if (!hasDropdownOpen) {
          setIsNavVisible(false);
        }
        if (hideTimeout) {
          clearTimeout(hideTimeout);
        }
      }
    };

    window.addEventListener('mousemove', handleMouseMove);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (hideTimeout) {
        clearTimeout(hideTimeout);
      }
    };
  }, [hasDropdownOpen]);

  useEffect(() => {
    loadSong();
  }, []);

  const loadSong = async () => {
    try {
      setLoading(true);
      setError(null);
      const id = window.location.pathname.split('/').pop();
      const fetchedSong = await getSong(id ?? '');
      if (fetchedSong) {
        setSong(fetchedSong);
        setTransposedContent(fetchedSong.content ?? '');
      }
    } catch (err) {
      setError('Failed to load song. Please try again.');
      console.error('Error loading song:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (song) {
      const transposed = transposeSong(song.content ?? '', currentTranspose);
      setTransposedContent(transposed);
    }
  }, [currentTranspose, song]);

  const handleTranspose = (semitones: number) => {
    setCurrentTranspose(semitones);
  };

  const handleEdit = () => {
    if (!song) return;
    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: `/song/edit/${song.id}` } } });
      return;
    }
    const isOwner =
      (song.userId && user?.userId === song.userId) ||
      (song.ownerEmail && user?.email === song.ownerEmail);

    if (song.userId && song.userId !== 'anonymous' && !isOwner) {
      alert('You can only edit your own songs');
      return;
    }
    navigate(`/song/edit/${song.id}`);
  };

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCurrentTranspose(prev => {
          const newTranspose = prev + 1;
          return newTranspose >= 12 ? newTranspose - 12 : newTranspose;
        });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCurrentTranspose(prev => {
          const newTranspose = prev - 1;
          return newTranspose <= -12 ? newTranspose + 12 : newTranspose;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        setCurrentTranspose(0);
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, []);

  if (loading) {
    return <div className="loading">Loading...</div>;
  }

  if (error || !song) {
    return (
      <div className="view-song-page">
        <UnifiedNavBar mode="normal" />
        <div className="page-content">
          <div className="error">
            <p>{error ?? 'Song not found'}</p>
            <button onClick={() => navigate('/songs')}>Back to Library</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`view-song-page ${navActuallyVisible ? 'nav-visible' : ''}`}>
      <UnifiedNavBar
        mode="song-view"
        isVisible={isNavVisible}
        atTop={isAtTop}
        isDoubleColumn={isDoubleColumn}
        onVisibilityChange={setNavActuallyVisible}
        transpose={currentTranspose}
        onTranspose={handleTranspose}
        onDoubleColumnToggle={() => setIsDoubleColumn(prev => !prev)}
        onEdit={isOnline ? handleEdit : undefined}
        onAddToCollection={isAuthenticated ? () => setShowCollectionModal(true) : undefined}
        user={user}
        isAuthenticated={isAuthenticated}
        songOwnerId={song?.userId}
        songOwnerEmail={song?.ownerEmail}
        onDropdownChange={setHasDropdownOpen}
        hasPlayer={hasPlayer}
        playerVisible={hasPlayer && playerVisible}
        onTogglePlayer={togglePlayer}
      />

      <div
        ref={scrollContainerRef}
        onPointerDown={revealNavTemporarily}
        className={`view-song-container ${isDoubleColumn ? 'compact-mode' : ''} ${hasPlayer && playerVisible ? 'has-player' : ''}`}
      >
        <SongViewer
          songText={transposedContent}
          title={song.title}
          artist={song.artist}
          isDoubleColumn={isDoubleColumn}
        />
        <SongRecordings songId={song.id} />
      </div>

      <div className={`autoscroll-controls ${hasPlayer && playerVisible ? 'above-player' : ''}`}>
        <button
          type="button"
          className={autoScroll ? 'active' : ''}
          onClick={() => setAutoScroll((v) => !v)}
          aria-pressed={autoScroll}
          aria-label={autoScroll ? 'Pause auto-scroll' : 'Start auto-scroll'}
          title={autoScroll ? 'Pause auto-scroll' : 'Auto-scroll'}
        >
          {autoScroll ? '⏸' : '↕'}
        </button>
        {autoScroll && (
          <>
            <button type="button" onClick={() => changeSpeed(-1)} disabled={scrollSpeed <= AUTOSCROLL_MIN_SPEED} title="Slower (−5 px/s)">−</button>
            <span className="autoscroll-speed">{scrollSpeed} px/s</span>
            <button type="button" onClick={() => changeSpeed(1)} title="Faster (+5 px/s)">+</button>
          </>
        )}
      </div>

      {hasPlayer && playerVisible && (
        <YouTubePlayer videoId={song.youtubeId!} title={song.title} />
      )}

      {showCollectionModal && (
        <AddToCollectionModal songId={song.id} onClose={() => setShowCollectionModal(false)} />
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import './SongList.css';
import type { Song } from '../../types/song';
import type { SongMenuItem } from './views/CardsView';
import { SONG_VIEWS, DEFAULT_SONG_VIEW, getSongView, type SongViewId } from './views/registry';

interface SongListProps {
  songs: Song[];
  onSelectSong: (song: Song) => void;
  onNewSong?: () => void;
  onDeleteSong?: (song: Song) => void;
  /** When set, songs get a "Remove from collection" menu action */
  onRemoveSong?: (song: Song) => void;
  title?: string;
  showNewSongButton?: boolean;
  pageSize?: number;
}

const VIEW_STORAGE_KEY = 'open-chords:song-view';
const STATE_STORAGE_PREFIX = 'open-chords:list-state:';
const DEFAULT_PAGE_SIZE = 50;

type SortKey = 'title' | 'artist' | 'createdAt' | 'updatedAt' | 'random';

interface StoredListState {
  searchTerm: string;
  sortBy: SortKey;
  page: number;
  shuffleSeed: number;
}

const SORT_KEYS: SortKey[] = ['title', 'artist', 'createdAt', 'updatedAt', 'random'];

function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000_000);
}

/** Small deterministic PRNG so pages of a shuffled list stay in the same order. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithSeed<T>(items: T[], seed: number): T[] {
  const out = [...items];
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function readStoredListState(key: string): Partial<StoredListState> {
  try {
    const raw = window.sessionStorage.getItem(STATE_STORAGE_PREFIX + key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StoredListState>;
    const out: Partial<StoredListState> = {};
    if (typeof parsed.searchTerm === 'string') out.searchTerm = parsed.searchTerm;
    if (parsed.sortBy && SORT_KEYS.includes(parsed.sortBy)) out.sortBy = parsed.sortBy;
    if (Number.isInteger(parsed.page) && (parsed.page as number) >= 1) out.page = parsed.page as number;
    if (Number.isFinite(parsed.shuffleSeed)) out.shuffleSeed = parsed.shuffleSeed as number;
    return out;
  } catch {
    return {};
  }
}

function saveListState(key: string, state: StoredListState): void {
  try {
    window.sessionStorage.setItem(STATE_STORAGE_PREFIX + key, JSON.stringify(state));
  } catch {
    /* storage unavailable */
  }
}

function readStoredView(): SongViewId {
  try {
    const stored = window.localStorage.getItem(VIEW_STORAGE_KEY);
    if (stored && SONG_VIEWS.some((v) => v.id === stored)) {
      return stored as SongViewId;
    }
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_SONG_VIEW;
}

/**
 * SongList component - browse, search, sort and page through songs.
 * Renders the selected view (cards, list, …) from the view registry.
 */
function SongList({
  songs,
  onSelectSong,
  onNewSong,
  onDeleteSong,
  onRemoveSong,
  title = 'Song Library',
  showNewSongButton = true,
  pageSize = DEFAULT_PAGE_SIZE,
}: SongListProps) {
  const { user, isAuthenticated, isAdmin } = useAuth();
  const { isOnline } = useOffline();
  const location = useLocation();
  const stateKey = location.pathname;
  const initial = useRef(readStoredListState(stateKey));
  const initialRef = useRef(initial.current);
  const [searchTerm, setSearchTerm] = useState(initialRef.current.searchTerm ?? '');
  const [sortBy, setSortBy] = useState<SortKey>(initialRef.current.sortBy ?? 'title');
  const [viewId, setViewId] = useState<SongViewId>(readStoredView);
  const [page, setPage] = useState(initialRef.current.page ?? 1);
  const [shuffleSeed, setShuffleSeed] = useState(initialRef.current.shuffleSeed ?? randomSeed());
  const skipPageResetRef = useRef(true);
  const lastStateKeyRef = useRef(stateKey);

  // Re-hydrate when the same component instance is reused for another list
  // (e.g. moving from one collection page to another).
  useEffect(() => {
    if (lastStateKeyRef.current === stateKey) return;
    lastStateKeyRef.current = stateKey;
    const stored = readStoredListState(stateKey);
    setSearchTerm(stored.searchTerm ?? '');
    setSortBy(stored.sortBy ?? 'title');
    setPage(stored.page ?? 1);
    setShuffleSeed(stored.shuffleSeed ?? randomSeed());
    skipPageResetRef.current = true;
  }, [stateKey]);

  useEffect(() => {
    saveListState(stateKey, { searchTerm, sortBy, page, shuffleSeed });
  }, [stateKey, searchTerm, sortBy, page, shuffleSeed]);

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, viewId);
    } catch {
      /* storage unavailable */
    }
  }, [viewId]);

  const filteredSongs = useMemo(() => {
    const searchLower = searchTerm.toLowerCase();
    const filtered = songs.filter((song) => {
      const artist = song.artist ?? '';
      return (
        song.title.toLowerCase().includes(searchLower) ||
        artist.toLowerCase().includes(searchLower)
      );
    });

    if (sortBy === 'random') {
      return shuffleWithSeed(filtered, shuffleSeed);
    }

    return filtered.sort((a, b) => {
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'artist') {
        return (a.artist ?? '').localeCompare(b.artist ?? '') || a.title.localeCompare(b.title);
      }
      if (sortBy === 'createdAt') {
        return new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
      }
      if (sortBy === 'updatedAt') {
        return new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime();
      }
      return 0;
    });
  }, [songs, searchTerm, sortBy, shuffleSeed]);

  const pageCount = Math.max(1, Math.ceil(filteredSongs.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    // Keep the restored page on first render (returning from a song); reset to
    // page 1 only when the user changes the list controls or the data length.
    if (skipPageResetRef.current) {
      skipPageResetRef.current = false;
      return;
    }
    setPage(1);
  }, [searchTerm, sortBy, viewId, pageSize]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const startIndex = (currentPage - 1) * pageSize;
  const pageSongs = filteredSongs.slice(startIndex, startIndex + pageSize);

  const view = getSongView(viewId);
  const ViewComponent = view.component;

  const getMenuItems = (song: Song): SongMenuItem[] => {
    const items: SongMenuItem[] = [];
    const isOwner = isAuthenticated && user && song.userId === user.userId;
    const canDelete = isOnline && Boolean(onDeleteSong) && (isOwner || isAdmin);

    if (canDelete && onDeleteSong) {
      items.push({
        label: 'Delete',
        danger: true,
        onClick: () => {
          if (window.confirm(`Delete "${song.title}" by ${song.artist}?`)) {
            onDeleteSong(song);
          }
        },
      });
    }

    if (onRemoveSong && isOnline) {
      items.push({
        label: 'Remove from collection',
        onClick: () => onRemoveSong(song),
      });
    }

    return items;
  };

  return (
    <div className="song-list">
      <div className="song-list-header">
        <h2>{title}</h2>
        {showNewSongButton && isOnline && onNewSong && (
          <button className="btn-new-song" onClick={onNewSong}>
            + New Song
          </button>
        )}
      </div>

      <div className="song-list-controls">
        <input
          type="text"
          placeholder="Search songs or artists..."
          className="search-input"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />

        <select
          className="sort-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          aria-label="Sort songs"
        >
          <option value="title">Sort by Title</option>
          <option value="artist">Sort by Artist</option>
          <option value="createdAt">Newest added</option>
          <option value="updatedAt">Recently updated</option>
          <option value="random">Random shuffle</option>
        </select>

        {sortBy === 'random' && (
          <button
            type="button"
            className="shuffle-btn"
            onClick={() => {
              setShuffleSeed(randomSeed());
              setPage(1);
            }}
            title="Shuffle again"
          >
            🔀 Shuffle
          </button>
        )}

        <div className="view-switcher" role="group" aria-label="View">
          {SONG_VIEWS.map((v) => (
            <button
              key={v.id}
              className={`view-btn ${v.id === viewId ? 'active' : ''}`}
              onClick={() => setViewId(v.id)}
              title={`${v.label} view`}
              aria-pressed={v.id === viewId}
              aria-label={`${v.label} view`}
            >
              <span aria-hidden="true">{v.icon}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="song-count">
        <span>
          {filteredSongs.length} {filteredSongs.length === 1 ? 'song' : 'songs'}
        </span>
        {filteredSongs.length > pageSize && (
          <span className="song-count-range">
            {' '}
            · showing {startIndex + 1}–{Math.min(startIndex + pageSize, filteredSongs.length)}
          </span>
        )}
      </div>

      {filteredSongs.length === 0 && (
        <div className="empty-state">
          <p>
            {searchTerm
              ? 'No songs found matching your search'
              : 'No songs yet. Click "New Song" to add one!'}
          </p>
        </div>
      )}

      {filteredSongs.length > 0 && (
        <ViewComponent
          songs={pageSongs}
          groupByArtist={sortBy === 'artist' && viewId === 'cards'}
          onSelectSong={onSelectSong}
          getMenuItems={getMenuItems}
          showAdminBadge={isAdmin}
        />
      )}

      {pageCount > 1 && (
        <nav className="pagination" aria-label="Pagination">
          <button
            className="page-btn"
            onClick={() => setPage(1)}
            disabled={currentPage === 1}
            aria-label="First page"
          >
            «
          </button>
          <button
            className="page-btn"
            onClick={() => setPage(currentPage - 1)}
            disabled={currentPage === 1}
            aria-label="Previous page"
          >
            ‹ Prev
          </button>
          <span className="page-status">
            Page {currentPage} of {pageCount}
          </span>
          <button
            className="page-btn"
            onClick={() => setPage(currentPage + 1)}
            disabled={currentPage === pageCount}
            aria-label="Next page"
          >
            Next ›
          </button>
          <button
            className="page-btn"
            onClick={() => setPage(pageCount)}
            disabled={currentPage === pageCount}
            aria-label="Last page"
          >
            »
          </button>
        </nav>
      )}
    </div>
  );
}

export default SongList;

import { useEffect, useMemo, useState } from 'react';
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
const DEFAULT_PAGE_SIZE = 50;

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
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'title' | 'artist' | 'updatedAt'>('title');
  const [viewId, setViewId] = useState<SongViewId>(readStoredView);
  const [page, setPage] = useState(1);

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

    return filtered.sort((a, b) => {
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'artist') {
        return (a.artist ?? '').localeCompare(b.artist ?? '') || a.title.localeCompare(b.title);
      }
      if (sortBy === 'updatedAt') {
        return new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime();
      }
      return 0;
    });
  }, [songs, searchTerm, sortBy]);

  const pageCount = Math.max(1, Math.ceil(filteredSongs.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, sortBy, viewId, pageSize, songs]);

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
          onChange={(e) => setSortBy(e.target.value as 'title' | 'artist' | 'updatedAt')}
        >
          <option value="title">Sort by Title</option>
          <option value="artist">Sort by Artist</option>
          <option value="updatedAt">Sort by Recent</option>
        </select>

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

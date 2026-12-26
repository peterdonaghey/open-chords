import { useState } from 'react';
import type { Song } from '../../../types/song';

export interface SongMenuItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
}

export interface SongViewProps {
  songs: Song[];
  groupByArtist?: boolean;
  onSelectSong: (song: Song) => void;
  getMenuItems: (song: Song) => SongMenuItem[];
  showAdminBadge?: boolean;
}

interface SongCardProps {
  song: Song;
  onSelect: () => void;
  menuItems: SongMenuItem[];
  showAdminBadge?: boolean;
}

/**
 * Song card - the classic card tile with an optional "…" action menu
 */
export function SongCard({ song, onSelect, menuItems, showAdminBadge }: SongCardProps) {
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div className="song-card" onClick={onSelect}>
      <div className="song-card-content">
        <h3 className="song-card-title">{song.title}</h3>
        <p className="song-card-artist">{song.artist}</p>
        {showAdminBadge && song.userId && song.userId !== 'anonymous' && (
          <div className="song-card-meta">
            <span className="song-card-admin-badge">⚡ Admin</span>
          </div>
        )}
      </div>

      {menuItems.length > 0 && (
        <div className="song-card-actions">
          <button
            className="song-menu-btn"
            aria-label={`Actions for ${song.title}`}
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
          >
            ⋮
          </button>

          {showMenu && (
            <div className="song-menu">
              {menuItems.map((item) => (
                <button
                  key={item.label}
                  className={item.danger ? 'menu-item-delete' : 'menu-item'}
                  onClick={(e) => {
                    e.stopPropagation();
                    item.onClick();
                    setShowMenu(false);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function groupSongs(songs: Song[]): [string, Song[]][] {
  const groups = new Map<string, Song[]>();
  songs.forEach((song) => {
    const key = song.artist || 'Unknown artist';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(song);
  });
  return Array.from(groups.entries());
}

export default function CardsView({ songs, groupByArtist, onSelectSong, getMenuItems, showAdminBadge }: SongViewProps) {
  if (groupByArtist) {
    return (
      <div className="song-list-grouped">
        {groupSongs(songs).map(([artist, artistSongs]) => (
          <div key={artist} className="artist-group">
            <h3 className="artist-name">{artist}</h3>
            <div className="artist-songs">
              {artistSongs.map((song) => (
                <SongCard
                  key={song.id || song.path}
                  song={song}
                  onSelect={() => onSelectSong(song)}
                  menuItems={getMenuItems(song)}
                  showAdminBadge={showAdminBadge}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="song-list-items">
      {songs.map((song) => (
        <SongCard
          key={song.id || song.path}
          song={song}
          onSelect={() => onSelectSong(song)}
          menuItems={getMenuItems(song)}
          showAdminBadge={showAdminBadge}
        />
      ))}
    </div>
  );
}

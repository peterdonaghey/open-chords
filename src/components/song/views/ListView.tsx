import { useState } from 'react';
import type { SongViewProps } from './CardsView';

/**
 * List view - one compact row per song (title, artist, actions)
 */
export default function ListView({ songs, onSelectSong, getMenuItems }: SongViewProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  return (
    <div className="song-list-rows" role="list">
      {songs.map((song) => {
        const id = song.id || song.path || song.title;
        const menuItems = getMenuItems(song);
        return (
          <div
            key={id}
            role="listitem"
            className="song-row"
            onClick={() => onSelectSong(song)}
          >
            <span className="song-row-title">{song.title}</span>
            <span className="song-row-artist">{song.artist}</span>
            {menuItems.length > 0 && (
              <span className="song-row-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  className="song-menu-btn"
                  aria-label={`Actions for ${song.title}`}
                  onClick={() => setOpenMenuId(openMenuId === id ? null : id)}
                >
                  ⋮
                </button>
                {openMenuId === id && (
                  <span className="song-menu song-menu-row">
                    {menuItems.map((item) => (
                      <button
                        key={item.label}
                        className={item.danger ? 'menu-item-delete' : 'menu-item'}
                        onClick={() => {
                          item.onClick();
                          setOpenMenuId(null);
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </span>
                )}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

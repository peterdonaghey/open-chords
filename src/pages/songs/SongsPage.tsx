import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import UnifiedNavBar from '../../components/layout/UnifiedNavBar';
import SongList from '../../components/song/SongList';
import { getAllSongs, deleteSong, SONGS_SYNCED_EVENT } from '../../services/storage';
import { useScrollMemory, saveScrollPosition } from '../../utils/scrollMemory';
import type { Song } from '../../types/song';

/**
 * Songs Page - Browse and manage songs (PUBLIC)
 */
export default function SongsPage() {
  const navigate = useNavigate();
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadSongs();
  }, []);

  useScrollMemory('songs', !loading && !error);

  useEffect(() => {
    const handleSync = () => loadSongs();
    window.addEventListener(SONGS_SYNCED_EVENT, handleSync);
    return () => window.removeEventListener(SONGS_SYNCED_EVENT, handleSync);
  }, []);

  const loadSongs = async () => {
    try {
      setLoading(true);
      setError(null);
      const fetchedSongs = await getAllSongs();
      setSongs(fetchedSongs);
    } catch (err) {
      setError('Failed to load songs. Please try again.');
      console.error('Error loading songs:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSong = (song: Song) => {
    saveScrollPosition('songs');
    navigate(`/song/view/${song.id}`);
  };

  const handleNewSong = () => {
    navigate('/song/new');
  };

  const handleDeleteSong = async (song: Song) => {
    try {
      await deleteSong(song.id);
      await loadSongs();
    } catch (err) {
      setError('Failed to delete song. Please try again.');
      console.error('Error deleting song:', err);
    }
  };

  if (loading) {
    return (
      <div className="songs-page">
        <UnifiedNavBar mode="normal" />
        <div className="page-content">
          <div className="loading">Loading songs...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="songs-page">
        <UnifiedNavBar mode="normal" />
        <div className="page-content">
          <div className="error">{error}</div>
          <button onClick={loadSongs}>Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div className="songs-page">
      <UnifiedNavBar mode="normal" />
      <div className="page-content">
        <SongList
          songs={songs}
          onSelectSong={handleSelectSong}
          onNewSong={handleNewSong}
          onDeleteSong={handleDeleteSong}
        />
      </div>
    </div>
  );
}

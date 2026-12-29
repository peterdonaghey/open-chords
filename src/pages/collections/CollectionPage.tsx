import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import UnifiedNavBar from '../../components/layout/UnifiedNavBar';
import SongList from '../../components/song/SongList';
import { deleteCollection, getCollection, updateCollection } from '../../services/collections';
import { getAllSongs } from '../../services/storage';
import { useScrollMemory, saveScrollPosition } from '../../utils/scrollMemory';
import type { Collection, CollectionVisibility } from '../../types/collection';
import type { Song } from '../../types/song';
import '../../components/collections/Collections.css';

/**
 * Collection Page - one collection: its songs, and editing controls for the owner
 */
export default function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const [collection, setCollection] = useState<Collection | null>(null);
  const [allSongs, setAllSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setLoading(true);
        if (!id) throw new Error('Missing collection id');
        const [c, songs] = await Promise.all([getCollection(id), getAllSongs().catch(() => [] as Song[])]);
        if (cancelled) return;
        if (!c) {
          setError('Collection not found');
        } else {
          setCollection(c);
          setNameDraft(c.name);
        }
        setAllSongs(songs);
      } catch (err) {
        if (!cancelled) setError((err as Error).message || 'Failed to load collection');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [id, isAuthenticated]);

  useScrollMemory(`collection:${id ?? ''}`, !loading && !error && Boolean(collection));

  const handleOpenSong = (song: Song) => {
    saveScrollPosition(`collection:${id ?? ''}`);
    navigate(`/song/view/${song.id}`);
  };

  const isOwner = Boolean(
    collection && user && (collection.userId === user.userId || collection.ownerEmail === user.email)
  );

  const collectionSongs = useMemo(() => {
    if (!collection) return [];
    const byId = new Map(allSongs.map((s) => [s.id, s]));
    return collection.songIds
      .map((sid) => byId.get(sid))
      .filter((s): s is Song => Boolean(s));
  }, [collection, allSongs]);

  const pickerSongs = useMemo(() => {
    if (!collection) return [];
    const inCollection = new Set(collection.songIds);
    const q = pickerQuery.toLowerCase();
    return allSongs
      .filter((s) => !inCollection.has(s.id))
      .filter((s) => !q || s.title.toLowerCase().includes(q) || (s.artist ?? '').toLowerCase().includes(q))
      .slice(0, 200);
  }, [allSongs, collection, pickerQuery]);

  const save = async (patch: { name?: string; visibility?: CollectionVisibility; songIds?: string[] }) => {
    if (!collection) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateCollection(collection.id, patch);
      setCollection(updated);
    } catch (err) {
      setError((err as Error).message || 'Failed to update collection');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveName = async () => {
    const name = nameDraft.trim();
    if (!name) return;
    setRenaming(false);
    await save({ name });
  };

  const toggleVisibility = async () => {
    if (!collection) return;
    await save({ visibility: collection.visibility === 'public' ? 'private' : 'public' });
  };

  const handleRemoveSong = async (song: Song) => {
    if (!collection) return;
    await save({ songIds: collection.songIds.filter((sid) => sid !== song.id) });
  };

  const handleAddSong = async (song: Song) => {
    if (!collection) return;
    await save({ songIds: [...collection.songIds, song.id] });
    setShowPicker(false);
    setPickerQuery('');
  };

  const handleDeleteCollection = async () => {
    if (!collection) return;
    if (!window.confirm(`Delete collection "${collection.name}"? The songs themselves are not deleted.`)) return;
    try {
      await deleteCollection(collection.id);
      navigate('/collections');
    } catch (err) {
      setError((err as Error).message || 'Failed to delete collection');
    }
  };

  if (loading) {
    return (
      <div className="songs-page">
        <UnifiedNavBar mode="normal" />
        <div className="page-content collection-page"><div className="loading">Loading collection...</div></div>
      </div>
    );
  }

  if (error || !collection) {
    return (
      <div className="songs-page">
        <UnifiedNavBar mode="normal" />
        <div className="page-content collection-page">
          <div className="error">{error || 'Collection not found'}</div>
          <button className="btn-secondary" onClick={() => navigate('/collections')}>All Collections</button>
        </div>
      </div>
    );
  }

  return (
    <div className="songs-page">
      <UnifiedNavBar mode="normal" />
      <div className="page-content collection-page">
        <div className="collection-header">
          <div className="collection-header-actions">
            {renaming ? (
              <>
                <input
                  className="collection-name-input"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleSaveName(); }}
                  aria-label="Collection name"
                  autoFocus
                />
                <button className="btn-secondary" onClick={handleSaveName} disabled={saving}>Save</button>
                <button className="btn-secondary" onClick={() => { setRenaming(false); setNameDraft(collection.name); }}>Cancel</button>
              </>
            ) : (
              <h2>{collection.name}</h2>
            )}
            <span className={`collection-badge ${collection.visibility}`}>
              {collection.visibility === 'public' ? 'Public' : 'Private'}
            </span>
            <span className="song-count">{collectionSongs.length} {collectionSongs.length === 1 ? 'song' : 'songs'}</span>
          </div>

          <div className="collection-header-actions">
            {isOwner && !renaming && (
              <>
                <button className="btn-secondary" onClick={() => setRenaming(true)}>Rename</button>
                <button className="btn-secondary" onClick={toggleVisibility} disabled={saving}>
                  {collection.visibility === 'public' ? 'Make private' : 'Make public'}
                </button>
                <button className="btn-secondary" onClick={() => setShowPicker(true)}>+ Add songs</button>
                <button className="btn-secondary danger" onClick={handleDeleteCollection}>Delete</button>
              </>
            )}
            <button className="btn-secondary" onClick={() => navigate('/collections')}>All Collections</button>
          </div>
        </div>

        {error && <div className="error">{error}</div>}

        <SongList
          songs={collectionSongs}
          title="Songs"
          showNewSongButton={false}
          onSelectSong={handleOpenSong}
          onRemoveSong={isOwner ? handleRemoveSong : undefined}
        />

        {showPicker && (
          <div className="modal-backdrop" onClick={() => setShowPicker(false)}>
            <div className="modal-card" role="dialog" aria-label="Add songs" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3>Add songs</h3>
                <button className="modal-close" onClick={() => setShowPicker(false)} aria-label="Close">✕</button>
              </div>
              <div className="song-picker">
                <input
                  type="text"
                  placeholder="Search songs or artists..."
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  autoFocus
                />
                <ul className="song-picker-list">
                  {pickerSongs.map((s) => (
                    <li key={s.id} className="song-picker-item">
                      <span>{s.title} <small>— {s.artist}</small></span>
                      <button onClick={() => handleAddSong(s)} disabled={saving}>+ Add</button>
                    </li>
                  ))}
                  {pickerSongs.length === 0 && <li className="modal-empty">No matching songs</li>}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

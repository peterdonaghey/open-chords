import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { createCollection, getCollections, updateCollection } from '../../services/collections';
import type { Collection } from '../../types/collection';
import './Collections.css';

interface AddToCollectionModalProps {
  songId: string;
  onClose: () => void;
}

/**
 * Modal for adding/removing the current song from the user's collections
 */
export default function AddToCollectionModal({ songId, onClose }: AddToCollectionModalProps) {
  const { user } = useAuth();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    getCollections()
      .then((all) => {
        // Only collections the user can actually change are worth showing here —
        // public collections owned by someone else are read-only for this user.
        const mine = all.filter((c) =>
          (user?.userId && c.userId === user.userId) ||
          (user?.email && c.ownerEmail === user.email));
        setCollections(mine);
      })
      .catch((err) => setError(err.message || 'Failed to load collections'))
      .finally(() => setLoading(false));
  }, [user?.userId, user?.email]);

  const toggle = async (collection: Collection) => {
    const has = collection.songIds.includes(songId);
    const songIds = has
      ? collection.songIds.filter((id) => id !== songId)
      : [...collection.songIds, songId];

    setBusyId(collection.id);
    setError(null);
    try {
      const updated = await updateCollection(collection.id, { songIds });
      setCollections((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      setError((err as Error).message || 'Failed to update collection');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusyId('new');
    setError(null);
    try {
      const created = await createCollection({ name, visibility: 'private', songIds: [songId] });
      setCollections((prev) => [created, ...prev]);
      setNewName('');
    } catch (err) {
      setError((err as Error).message || 'Failed to create collection');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-label="Add to collection" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Add to collection</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {error && <div className="modal-error">{error}</div>}

        <div className="modal-new">
          <input
            type="text"
            placeholder="New collection name..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
          />
          <button onClick={handleCreate} disabled={!newName.trim() || busyId === 'new'}>
            Create
          </button>
        </div>

        {loading ? (
          <div className="modal-loading">Loading collections...</div>
        ) : collections.length === 0 ? (
          <div className="modal-empty">No collections yet — create one above.</div>
        ) : (
          <ul className="modal-collection-list">
            {collections.map((c) => {
              const inCollection = c.songIds.includes(songId);
              return (
                <li key={c.id}>
                  <button
                    className={`modal-collection-item ${inCollection ? 'selected' : ''}`}
                    onClick={() => toggle(c)}
                    disabled={busyId === c.id}
                  >
                    <span className="modal-check">{inCollection ? '✓' : '＋'}</span>
                    <span className="modal-collection-name">{c.name}</span>
                    <span className="collection-badge">{c.visibility === 'public' ? 'Public' : 'Private'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

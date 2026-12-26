import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import UnifiedNavBar from '../../components/layout/UnifiedNavBar';
import { createCollection, getCollections } from '../../services/collections';
import type { Collection, CollectionVisibility } from '../../types/collection';
import '../../components/collections/Collections.css';

/**
 * Collections Page - public collections plus the signed-in user's own
 */
export default function CollectionsPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newVisibility, setNewVisibility] = useState<CollectionVisibility>('private');
  const [creating, setCreating] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      setCollections(await getCollections());
    } catch (err) {
      setError((err as Error).message || 'Failed to load collections');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isAuthenticated]);

  const isMine = (c: Collection) =>
    Boolean(user) && (c.userId === user?.userId || c.ownerEmail === user?.email);

  const mine = collections.filter(isMine);
  const publicOnes = collections.filter((c) => c.visibility === 'public' && !isMine(c));

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    setError(null);
    try {
      const created = await createCollection({ name, visibility: newVisibility, songIds: [] });
      navigate(`/collection/${created.id}`);
    } catch (err) {
      setError((err as Error).message || 'Failed to create collection');
    } finally {
      setCreating(false);
    }
  };

  const renderCards = (items: Collection[]) => (
    <div className="collection-card-grid">
      {items.map((c) => (
        <div key={c.id} className="collection-card" onClick={() => navigate(`/collection/${c.id}`)}>
          <h3 className="collection-card-title">{c.name}</h3>
          <div className="collection-card-meta">
            <span className={`collection-badge ${c.visibility}`}>
              {c.visibility === 'public' ? 'Public' : 'Private'}
            </span>
            <span>{c.songIds?.length ?? 0} {c.songIds?.length === 1 ? 'song' : 'songs'}</span>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="songs-page">
      <UnifiedNavBar mode="normal" />
      <div className="page-content collection-page">
        <div className="collection-header">
          <h2>Collections</h2>
          <button className="btn-secondary" onClick={() => navigate('/songs')}>All Songs</button>
        </div>

        {isAuthenticated && (
          <div className="collection-new-form">
            <input
              type="text"
              placeholder="New collection name..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
            />
            <select
              value={newVisibility}
              onChange={(e) => setNewVisibility(e.target.value as CollectionVisibility)}
              aria-label="Visibility"
            >
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
            <button className="btn-new-song" onClick={handleCreate} disabled={!newName.trim() || creating}>
              + Create
            </button>
          </div>
        )}

        {error && <div className="error">{error}</div>}
        {loading && <div className="loading">Loading collections...</div>}

        {!loading && (
          <>
            {isAuthenticated && (
              <>
                <h3 className="collection-section-title">My Collections</h3>
                {mine.length === 0 ? (
                  <div className="empty-state"><p>You have no collections yet.</p></div>
                ) : renderCards(mine)}
              </>
            )}

            <h3 className="collection-section-title">Public Collections</h3>
            {publicOnes.length === 0 ? (
              <div className="empty-state"><p>No public collections yet.</p></div>
            ) : renderCards(publicOnes)}
          </>
        )}
      </div>
    </div>
  );
}

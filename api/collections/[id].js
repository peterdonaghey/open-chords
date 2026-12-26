// API endpoint: GET /api/collections/[id] - get one collection (PUBLIC if public, else owner)
// API endpoint: PUT /api/collections/[id] - update a collection (OWNER or ADMIN)
// API endpoint: DELETE /api/collections/[id] - delete a collection (OWNER or ADMIN)
import { getCollectionById, updateCollection, deleteCollection } from '../_collections.js';
import { authenticateRequest } from '../_auth.js';

function toApiShape(collection) {
  return { ...collection, id: collection.collectionId };
}

function isOwner(collection, auth) {
  return Boolean(auth) && (
    collection.userId === auth.userId ||
    (collection.ownerEmail && collection.ownerEmail === auth.email)
  );
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const id = req.query.id;
  if (!id) {
    return res.status(400).json({ error: 'Collection id is required' });
  }

  try {
    const collection = await getCollectionById(String(id));
    if (!collection) {
      return res.status(404).json({ error: 'Collection not found' });
    }

    if (req.method === 'GET') {
      if (collection.visibility !== 'public') {
        let auth = null;
        try {
          auth = await authenticateRequest(req);
        } catch {
          auth = null;
        }
        if (!isOwner(collection, auth) && !auth?.isAdmin) {
          return res.status(404).json({ error: 'Collection not found' });
        }
      }
      return res.status(200).json(toApiShape(collection));
    }

    let auth;
    try {
      auth = await authenticateRequest(req);
    } catch (error) {
      return res.status(401).json({ error: 'Authentication required', message: error.message });
    }

    if (!isOwner(collection, auth) && !auth.isAdmin) {
      return res.status(403).json({ error: 'You do not have permission to change this collection' });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const updated = await updateCollection(collection.userId, collection.collectionId, {
        name: body.name,
        description: body.description,
        visibility: body.visibility,
        songIds: body.songIds,
      });
      return res.status(200).json(toApiShape(updated));
    }

    if (req.method === 'DELETE') {
      await deleteCollection(collection.userId, collection.collectionId);
      return res.status(200).json({ success: true, id: collection.collectionId });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Error in collections item endpoint:', error);
    return res.status(500).json({ error: 'Internal server error', message: error.message });
  }
}

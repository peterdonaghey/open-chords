// API endpoint: GET /api/collections - list public collections + caller's own (private included)
// API endpoint: POST /api/collections - create a collection (AUTH REQUIRED)
import { listAllCollections, saveCollection } from './_collections.js';
import { authenticateRequest } from './_auth.js';

function toApiShape(collection) {
  return { ...collection, id: collection.collectionId };
}

async function optionalAuth(req) {
  try {
    return await authenticateRequest(req);
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    const auth = await optionalAuth(req);
    const all = await listAllCollections();
    const visible = all
      .filter((c) => c.visibility === 'public' || (auth && (c.userId === auth.userId || c.ownerEmail === auth.email)))
      .map(toApiShape)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return res.status(200).json(visible);
  }

  if (req.method === 'POST') {
    let auth;
    try {
      auth = await authenticateRequest(req);
    } catch (error) {
      return res.status(401).json({ error: 'Authentication required', message: error.message });
    }

    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ error: 'Collection name is required' });
    }

    const id = body.id ? String(body.id) : String(Date.now());
    const collection = {
      id,
      name,
      description: typeof body.description === 'string' ? body.description : '',
      visibility: body.visibility === 'public' ? 'public' : 'private',
      songIds: Array.isArray(body.songIds) ? body.songIds : [],
    };

    try {
      const saved = await saveCollection(auth.userId, collection, auth.email);
      return res.status(201).json(toApiShape(saved));
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException') {
        return res.status(409).json({ error: 'Collection id already exists' });
      }
      console.error('Error creating collection:', error);
      return res.status(500).json({ error: 'Internal server error', message: error.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

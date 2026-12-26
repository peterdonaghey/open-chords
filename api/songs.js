// API endpoint: GET /api/songs - List all songs (PUBLIC)
// API endpoint: POST /api/songs - Create a new song (AUTH REQUIRED)
import { listSongs, listAllSongs, saveSong } from './_dynamodb.js';
import { authenticateRequest } from './_auth.js';

export default async function handler(req, res) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    if (req.method === 'GET') {
      // List all songs - PUBLIC, no auth required
      const songs = await listAllSongs();
      // Transform songId to id for frontend compatibility
      let transformedSongs = songs.map(song => ({
        ...song,
        id: song.songId,
      }));

      // ?summary=1 returns list metadata only (no chart text) — much smaller payload
      // for the browse pages; the full song is fetched by id when opened.
      if (req.query.summary === '1') {
        transformedSongs = transformedSongs.map(({ content: _content, ...rest }) => rest);
      }

      return res.status(200).json(transformedSongs);
    }

    if (req.method === 'POST') {
      // Create a new song - AUTH OPTIONAL (allows anonymous)
      let userId = 'anonymous';
      let ownerEmail = 'anonymous';
      
      try {
        // Try to authenticate, but allow anonymous if no auth provided
        const authResult = await authenticateRequest(req); // Returns { userId, email, isAdmin }
        userId = authResult.userId;        // Extract userId from object
        ownerEmail = authResult.email;     // Extract email from object
      } catch (error) {
        // If authentication fails, use anonymous
        console.log('No authentication provided, creating anonymous song');
      }
      
      const song = req.body;

      // Validate required fields
      if (!song.id || !song.title || !song.content) {
        return res.status(400).json({ error: 'Missing required fields: id, title, content' });
      }

      const savedSong = await saveSong(userId, song, ownerEmail); // Pass ownerEmail as 3rd param
      // Transform songId to id for frontend compatibility
      return res.status(201).json({
        ...savedSong,
        id: savedSong.songId,
      });
    }

    // Method not allowed
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('API Error:', error);
    
    // Handle authentication errors (JWT validation, missing auth, etc.)
    if (error.message?.includes('authorization') || 
        error.message?.includes('token') || 
        error.message?.includes('jwt') ||
        error.message?.includes('No authorization') ||
        error.name === 'JsonWebTokenError' ||
        error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Unauthorized', message: error.message });
    }
    
    return res.status(500).json({ error: 'Internal server error', message: error.message });
  }
}

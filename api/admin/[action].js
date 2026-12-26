// Admin API dispatcher - keeps the deployment at one serverless function for
// all admin actions (the Hobby plan allows at most 12 functions per deployment).
// Routes: /api/admin/users, /api/admin/songs, /api/admin/delete-user,
// /api/admin/update-role, /api/admin/reset-password
import usersHandler from './_users.js';
import songsHandler from './_songs.js';
import deleteUserHandler from './_delete-user.js';
import updateRoleHandler from './_update-role.js';
import resetPasswordHandler from './_reset-password.js';

const handlers = {
  users: usersHandler,
  songs: songsHandler,
  'delete-user': deleteUserHandler,
  'update-role': updateRoleHandler,
  'reset-password': resetPasswordHandler,
};

export default async function handler(req, res) {
  const action = String(req.query.action || '').replace(/^\/+|\/+$/g, '');
  const fn = handlers[action];

  if (!fn) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(404).json({ error: 'Unknown admin action' });
  }

  return fn(req, res);
}

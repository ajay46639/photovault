import express from 'express';
import { isDbConfigured } from '../config/env.js';
import { query } from '../db/pool.js';

const router = express.Router();

router.get('/stats', async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.json({
        mode: 'demo',
        totalUniqueFiles: 8,
        totalProtectedBytes: 81048302,
        duplicateHashesCount: 0,
      });
    }
    const totalRes = await query(
      'SELECT COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::bigint AS bytes FROM media_items WHERE user_id = $1',
      [req.user.id]
    );
    const dupRes = await query(
      'SELECT COUNT(*)::int AS dups FROM (SELECT sha256_hash FROM media_items WHERE user_id = $1 GROUP BY sha256_hash HAVING COUNT(*) > 1) sub',
      [req.user.id]
    );
    res.json({
      mode: 'live',
      totalUniqueFiles: totalRes.rows[0].count,
      totalProtectedBytes: Number(totalRes.rows[0].bytes),
      duplicateHashesCount: dupRes.rows[0].dups,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

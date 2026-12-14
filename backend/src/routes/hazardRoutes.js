const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const User = require('../models/User');
const { upload } = require('../middleware/upload');
const { requireAuth, requireRole } = require('../middleware/auth');
const { createHazard, getHazards, deleteHazard, flagHazard, verifyHazard, getFlaggedHazards, dismissFlags } = require('../controllers/hazardController');

// Like requireAuth, but doesn't block anonymous visitors. If a valid token is
// sent, req.user is filled in so the feed can show admin-only info and
// "you already flagged this". Invalid/missing tokens are simply ignored.
const optionalAuth = async (req, res, next) => {
  const header = req.header('Authorization');
  if (!header) return next();

  try {
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : header;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (user) req.user = user;
  } catch (err) {
    // ignore — treat as anonymous
  }
  next();
};

router.get('/', optionalAuth, getHazards);
router.get('/flagged', requireAuth, requireRole('admin'), getFlaggedHazards); // admin moderation queue
router.post('/report', requireAuth, upload.single('image'), createHazard);
router.delete('/:id', requireAuth, deleteHazard);
router.post('/:id/flag', requireAuth, flagHazard);
router.post('/:id/verify', requireAuth, verifyHazard);
router.post('/:id/dismiss-flags', requireAuth, requireRole('admin'), dismissFlags);

module.exports = router;
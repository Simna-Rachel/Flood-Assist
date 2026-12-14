const Hazard = require('../models/Hazard');
const { FLAG_REASONS } = require('../models/Hazard');
const { cloudinary } = require('../middleware/upload');

// Shapes a hazard for the client.
// - Everyone gets flagCount (so the feed can show "flagged" warnings).
// - Only admins get the full flags list (who flagged and why).
// - Each viewer gets flaggedByMe so the Flag button can be disabled.
const serializeHazard = (hazardDoc, viewer) => {
  const h = hazardDoc.toObject ? hazardDoc.toObject() : hazardDoc;
  const allFlags = h.flags || [];
  const activeFlags = allFlags.filter((f) => !f.dismissed); // flags an admin hasn't reviewed yet
  const verifications = h.verifications || [];
  const viewerId = viewer ? String(viewer._id || viewer.id) : null;

  const out = {
    ...h,
    flagCount: activeFlags.length,
    // dismissed flags still count here so the same person can't flag the same report again
    flaggedByMe: viewerId ? allFlags.some((f) => String(f.user && (f.user._id || f.user)) === viewerId) : false,
    verifyCount: verifications.length,
    verifiedByMe: viewerId ? verifications.some((v) => String(v) === viewerId) : false
  };
  delete out.verifications; // don't expose who verified

  if (viewer && viewer.role === 'admin') {
    out.flags = activeFlags;
  } else {
    delete out.flags;
  }
  return out;
};

// Create a new hazard report
exports.createHazard = async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      hazardType,
      severity,
      location,
      locationLabel,
      latitude,
      longitude
    } = req.body;

    // 1. Image Cloudinary URL (+ public id so we can delete it later)
    const imageUrl = req.file ? req.file.path : null;
    const imagePublicId = req.file ? (req.file.filename || null) : null;

    // 2. Map hazardType (falls back to category if hazardType wasn't explicitly passed)
    const typeOfHazard = hazardType || category || 'General';

    // 3. Parse location object or build GeoJSON coordinates [lng, lat]
    let parsedLocation = location;
    if (typeof location === 'string') {
      try {
        parsedLocation = JSON.parse(location);
      } catch (e) {
        parsedLocation = null;
      }
    }

    // Ensure GeoJSON format: { type: 'Point', coordinates: [longitude, latitude] }
    if (!parsedLocation || !parsedLocation.coordinates) {
      const lat = parseFloat(latitude || (parsedLocation && parsedLocation.lat) || 0);
      const lng = parseFloat(longitude || (parsedLocation && parsedLocation.lng) || 0);

      parsedLocation = {
        type: 'Point',
        coordinates: [lng, lat] // MongoDB expects [Longitude, Latitude]
      };
    }

    // 4. Save Hazard document
    const hazard = new Hazard({
      title,
      description,
      category: category || typeOfHazard,
      hazardType: typeOfHazard,
      severity: severity || 'Medium',
      locationLabel,
      location: parsedLocation,
      imageUrl,
      imagePublicId,
      reportedBy: req.user ? (req.user.id || req.user._id) : null
    });

    await hazard.save();
    return res.status(201).json(serializeHazard(hazard, req.user));

  } catch (error) {
    console.error('--- CREATE HAZARD ERROR ---');
    console.error(error);
    console.error('---------------------------');

    return res.status(500).json({
      message: 'Error creating hazard report',
      error: error.message
    });
  }
};

// Get all hazards
exports.getHazards = async (req, res) => {
  try {
    const hazards = await Hazard.find()
      .populate('reportedBy', 'name email')
      .sort({ createdAt: -1 });

    return res.json(hazards.map((h) => serializeHazard(h, req.user)));
  } catch (error) {
    console.error('GET HAZARDS ERROR:', error);
    return res.status(500).json({
      message: 'Error fetching hazards',
      error: error.message
    });
  }
};

// Delete a hazard — allowed for the admin, or the person who posted it.
exports.deleteHazard = async (req, res) => {
  try {
    const hazard = await Hazard.findById(req.params.id);
    if (!hazard) {
      return res.status(404).json({ message: 'Report not found' });
    }

    const isAdmin = req.user.role === 'admin';
    const isOwner = hazard.reportedBy && String(hazard.reportedBy) === String(req.user._id);

    if (!isAdmin && !isOwner) {
      return res.status(403).json({ message: 'You can only delete your own reports' });
    }

    const imagePublicId = hazard.imagePublicId;

    // Delete from the database first so the report is gone no matter what
    await hazard.deleteOne();

    // Then clean up the Cloudinary photo in the background (never blocks or fails the delete)
    if (imagePublicId) {
      try {
        Promise.resolve(cloudinary.uploader.destroy(imagePublicId)).catch((imgErr) => {
          console.warn('Cloudinary delete failed:', imgErr.message);
        });
      } catch (imgErr) {
        console.warn('Cloudinary delete failed:', imgErr.message);
      }
    }

    return res.json({ message: 'Report deleted', id: req.params.id });
  } catch (error) {
    console.error('DELETE HAZARD ERROR:', error);
    return res.status(500).json({ message: 'Error deleting report', error: error.message });
  }
};

// Flag a hazard as misleading / fake / etc. Admins don't flag (they delete instead),
// and you can't flag your own report. One flag per user per report.
exports.flagHazard = async (req, res) => {
  try {
    const { reason, note } = req.body;

    if (!FLAG_REASONS.includes(reason)) {
      return res.status(400).json({ message: `Reason must be one of: ${FLAG_REASONS.join(', ')}` });
    }

    if (req.user.role === 'admin') {
      return res.status(403).json({ message: 'Admins can delete reports directly instead of flagging' });
    }

    const hazard = await Hazard.findById(req.params.id);
    if (!hazard) {
      return res.status(404).json({ message: 'Report not found' });
    }

    if (hazard.reportedBy && String(hazard.reportedBy) === String(req.user._id)) {
      return res.status(400).json({ message: 'You cannot flag your own report' });
    }

    const alreadyFlagged = hazard.flags.some((f) => String(f.user) === String(req.user._id));
    if (alreadyFlagged) {
      return res.status(409).json({ message: 'You have already flagged this report' });
    }

    hazard.flags.push({
      user: req.user._id,
      reason,
      note: typeof note === 'string' ? note.trim().slice(0, 300) : ''
    });
    await hazard.save();

    return res.json({ message: 'Report flagged for admin review', flagCount: hazard.flags.length });
  } catch (error) {
    console.error('FLAG HAZARD ERROR:', error);
    return res.status(500).json({ message: 'Error flagging report', error: error.message });
  }
};


// Verify / un-verify a report (toggle). One verification per user, stored on the server
// so the count is shared by everyone and survives refreshes. You can't verify your own report.
exports.verifyHazard = async (req, res) => {
  try {
    const hazard = await Hazard.findById(req.params.id);
    if (!hazard) {
      return res.status(404).json({ message: 'Report not found' });
    }

    if (hazard.reportedBy && String(hazard.reportedBy) === String(req.user._id)) {
      return res.status(400).json({ message: 'You cannot verify your own report' });
    }

    const userId = String(req.user._id);
    const already = hazard.verifications.some((v) => String(v) === userId);

    if (already) {
      hazard.verifications = hazard.verifications.filter((v) => String(v) !== userId);
    } else {
      hazard.verifications.push(req.user._id);
    }
    await hazard.save();

    return res.json({ verifyCount: hazard.verifications.length, verifiedByMe: !already });
  } catch (error) {
    console.error('VERIFY HAZARD ERROR:', error);
    return res.status(500).json({ message: 'Error verifying report', error: error.message });
  }
};


// ADMIN: all reports that have flags nobody has reviewed yet (the moderation queue).
exports.getFlaggedHazards = async (req, res) => {
  try {
    const hazards = await Hazard.find({ flags: { $elemMatch: { dismissed: { $ne: true } } } })
      .populate('reportedBy', 'name email')
      .populate('flags.user', 'name email')
      .sort({ updatedAt: -1 });

    return res.json(hazards.map((h) => serializeHazard(h, req.user)));
  } catch (error) {
    console.error('GET FLAGGED HAZARDS ERROR:', error);
    return res.status(500).json({ message: 'Error fetching flagged reports', error: error.message });
  }
};

// ADMIN: review done, report is fine — clear it from the queue but keep the post.
exports.dismissFlags = async (req, res) => {
  try {
    const hazard = await Hazard.findById(req.params.id);
    if (!hazard) {
      return res.status(404).json({ message: 'Report not found' });
    }

    hazard.flags.forEach((f) => { f.dismissed = true; });
    hazard.markModified('flags');
    await hazard.save();

    return res.json({ message: 'Flags dismissed', id: req.params.id });
  } catch (error) {
    console.error('DISMISS FLAGS ERROR:', error);
    return res.status(500).json({ message: 'Error dismissing flags', error: error.message });
  }
};
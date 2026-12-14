const mongoose = require('mongoose');

// Reasons a user can give when flagging a report.
const FLAG_REASONS = ['misleading', 'fake', 'duplicate', 'inappropriate', 'other'];

const flagSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, enum: FLAG_REASONS, required: true },
  note: { type: String, maxlength: 300, default: '' },
  dismissed: { type: Boolean, default: false }, // true once an admin has reviewed and kept the report
  createdAt: { type: Date, default: Date.now }
}, { _id: false });

const hazardSchema = new mongoose.Schema({
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  hazardType: { type: String, required: true },
  description: { type: String },
  locationLabel: { type: String }, // human-readable landmark, e.g. "Near Central Bridge, Kochi"
  imageUrl: { type: String, default: null }, // Cloudinary URL (or legacy relative path)
  imagePublicId: { type: String, default: null }, // Cloudinary id, used to delete the photo
  location: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true } // [lng, lat]
  },
  status: { type: String, enum: ['active', 'resolved'], default: 'active' },
  flags: { type: [flagSchema], default: [] },
  verifications: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // users who verified this report
  offlineSyncId: { type: String }
}, { timestamps: true });

hazardSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('Hazard', hazardSchema);
module.exports.FLAG_REASONS = FLAG_REASONS;
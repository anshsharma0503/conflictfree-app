import mongoose from 'mongoose';

const resetSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  email: { type: String, required: true },
  purpose: { type: String, enum: ['reset', 'google_notice'], required: true },
  tokenHash: { type: String, unique: true, sparse: true },
  createdAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
  usedAt: { type: Date, default: null },
});

resetSchema.index({ user: 1, purpose: 1 }, { unique: true });

export default mongoose.model('PasswordResetToken', resetSchema);

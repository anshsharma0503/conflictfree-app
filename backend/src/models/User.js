import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true },
  googleId: { type: String, unique: true, sparse: true },
  passwordHash: { type: String, select: false, required() { return !this.googleId; } },
  timezone: { type: String, default: 'UTC' },
  emailVerified: { type: Boolean, default: false },
  verificationRequests: { type: [Date], default: undefined },
  passwordResetRequests: { type: [Date], default: undefined },
  sessionVersion: { type: Number, default: 0 },
}, { timestamps: true });

export default mongoose.model('User', userSchema);

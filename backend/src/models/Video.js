import mongoose from 'mongoose';

const videoSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    originalName: { type: String, required: true },
    filename: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    tenantId: { type: String, required: true },
    status: {
      type: String,
      enum: ['uploaded', 'processing', 'safe', 'flagged', 'error'],
      default: 'uploaded'
    },
    sensitivityScore: { type: Number },
    processingProgress: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export default mongoose.model('Video', videoSchema);



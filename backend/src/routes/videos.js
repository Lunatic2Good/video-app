import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { fileURLToPath } from 'url';
import Video from '../models/Video.js';
import { auth, requireRole } from '../middleware/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + '-' + file.originalname.replace(/\s+/g, '_'));
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('video/')) {
      return cb(new Error('Only video files are allowed'));
    }
    cb(null, true);
  }
});

router.post(
  '/upload',
  auth,
  requireRole(['editor', 'admin']),
  upload.single('video'),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'No video file provided' });
      }

      const { title } = req.body;
      if (!title) {
        return res.status(400).json({ message: 'Title is required' });
      }

      const video = await Video.create({
        title,
        originalName: req.file.originalname,
        filename: req.file.filename,
        mimeType: req.file.mimetype,
        size: req.file.size,
        owner: req.user.id,
        tenantId: req.user.tenantId,
        status: 'processing',
        processingProgress: 0
      });

      const io = req.app.get('io');
      const room = `tenant:${req.user.tenantId}`;

      let progress = 0;
      const interval = setInterval(async () => {
        progress += 20;
        if (progress >= 100) {
          progress = 100;
        }

        video.processingProgress = progress;

        if (progress === 100) {
          video.status = Math.random() < 0.8 ? 'safe' : 'flagged';
          video.sensitivityScore = Math.round(Math.random() * 100);
          clearInterval(interval);
        }

        await video.save();

        io.to(room).emit('processingProgress', {
          videoId: video._id,
          progress: video.processingProgress,
          status: video.status,
          sensitivityScore: video.sensitivityScore
        });
      }, 1000);

      io.to(room).emit('videoUploaded', {
        videoId: video._id,
        title: video.title,
        status: video.status
      });

      res.status(201).json(video);
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: 'Upload failed' });
    }
  }
);

router.get('/', auth, async (req, res) => {
  try {
    const { status, q, fromDate, toDate, minSizeMb, maxSizeMb } = req.query;
    const query = { tenantId: req.user.tenantId };

    if (status && status !== 'all') {
      query.status = status;
    }

    if (q) {
      query.title = { $regex: q, $options: 'i' };
    }

    if (fromDate || toDate) {
      query.createdAt = {};
      if (fromDate) {
        query.createdAt.$gte = new Date(fromDate);
      }
      if (toDate) {
        // include entire end day
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    if (minSizeMb || maxSizeMb) {
      query.size = {};
      if (minSizeMb) {
        query.size.$gte = Number(minSizeMb) * 1024 * 1024;
      }
      if (maxSizeMb) {
        query.size.$lte = Number(maxSizeMb) * 1024 * 1024;
      }
    }

    const videos = await Video.find(query)
      .sort({ createdAt: -1 })
      .select('-__v');
    res.json(videos);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to fetch videos' });
  }
});

router.get('/:id/stream', auth, async (req, res) => {
  try {
    const video = await Video.findOne({
      _id: req.params.id,
      tenantId: req.user.tenantId
    });
    if (!video) {
      return res.status(404).json({ message: 'Video not found' });
    }

    const filePath = path.join(uploadDir, video.filename);
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (!range) {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': video.mimeType
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunkSize = end - start + 1;

    const stream = fs.createReadStream(filePath, { start, end });
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': video.mimeType
    });
    stream.pipe(res);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Streaming failed' });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const video = await Video.findOne({
      _id: req.params.id,
      tenantId: req.user.tenantId
    });
    if (!video) {
      return res.status(404).json({ message: 'Video not found' });
    }

    const filePath = path.join(uploadDir, video.filename);
    fs.unlink(filePath, (err) => {
      if (err && err.code !== 'ENOENT') {
        console.error('Failed to delete video file', err);
      }
    });

    await video.deleteOne();
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to delete video' });
  }
});

export default router;



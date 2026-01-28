import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import api from '../api.js';
import { useAuth } from '../AuthContext.jsx';

const socketUrl = 'http://localhost:4000';

const statusBadgeClass = (status) => {
  switch (status) {
    case 'safe':
      return 'badge badge-safe';
    case 'flagged':
      return 'badge badge-flagged';
    case 'processing':
      return 'badge badge-processing';
    default:
      return 'badge';
  }
};

const Dashboard = () => {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [videos, setVideos] = useState([]);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [minSizeMb, setMinSizeMb] = useState('');
  const [maxSizeMb, setMaxSizeMb] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [selectedVideoId, setSelectedVideoId] = useState(null);

  const filteredVideos = useMemo(
    () => (filter === 'all' ? videos : videos.filter((v) => v.status === filter)),
    [videos, filter]
  );

  useEffect(() => {
    const fetchVideos = async () => {
      try {
        const res = await api.get('/videos', {
          params: {
            status: filter,
            q: search || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            minSizeMb: minSizeMb || undefined,
            maxSizeMb: maxSizeMb || undefined
          }
        });
        setVideos(res.data);
      } catch {
        // ignore for now, could show toast
      }
    };
    fetchVideos();
  }, [filter, search, fromDate, toDate, minSizeMb, maxSizeMb]);

  useEffect(() => {
    if (!user) return;
    const socket = io(socketUrl, { transports: ['websocket'] });

    socket.on('connect', () => {
      socket.emit('joinTenant', user.tenantId);
    });

    socket.on('videoUploaded', (payload) => {
      setVideos((prev) => {
        const exists = prev.find((v) => v._id === payload.videoId);
        if (exists) return prev;
        return prev;
      });
    });

    socket.on('processingProgress', (payload) => {
      setVideos((prev) =>
        prev.map((v) =>
          v._id === payload.videoId
            ? {
              ...v,
              processingProgress: payload.progress,
              status: payload.status || v.status,
              sensitivityScore:
                payload.sensitivityScore !== undefined
                  ? payload.sensitivityScore
                  : v.sensitivityScore
            }
            : v
        )
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [user]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setUploadError('Please choose a video file');
      return;
    }
    setUploadError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('title', title || file.name);
      formData.append('video', file);
      const res = await api.post('/videos/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setVideos((prev) => [res.data, ...prev]);
      setTitle('');
      setFile(null);
      e.target.reset();
    } catch (err) {
      setUploadError(err.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const selectedVideo = videos.find((v) => v._id === selectedVideoId) || videos[0];
  const streamUrl =
    selectedVideo && token
      ? `http://localhost:4000/api/videos/${selectedVideo._id}/stream?token=${token}`
      : null;

  return (
    <div className="layout">
      <header className="topbar">
        <div className="topbar-left">
          <h1 className="app-title">Video App</h1>
        </div>
        <div className="user-info">
          <div>
            <div className="user-name">{user?.name}</div>
            <div className="user-meta">{user?.email}</div>
          </div>
          <button onClick={handleLogout} className="secondary-btn">
            Logout
          </button>
        </div>
      </header>

      <main className="content">
        <section className="grid-two">
          <div className="card">
            <div className="card-header">
              <div>
                <h2>History</h2>
                <p className="card-subtitle">
                  Browse your uploads and refine the list using filters.
                </p>
              </div>
            </div>
            <div className="filters-row">
              <div className="filters-main">
                <input
                  type="text"
                  placeholder="Search title..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="select"
                >
                  <option value="all">All</option>
                  <option value="processing">Processing</option>
                  <option value="safe">Safe</option>
                  <option value="flagged">Flagged</option>
                </select>
              </div>
              <div className="filters-meta">
                <label>
                  From
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                </label>
                <label>
                  To
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                  />
                </label>
                <label>
                  Min MB
                  <input
                    type="number"
                    min="0"
                    value={minSizeMb}
                    onChange={(e) => setMinSizeMb(e.target.value)}
                  />
                </label>
                <label>
                  Max MB
                  <input
                    type="number"
                    min="0"
                    value={maxSizeMb}
                    onChange={(e) => setMaxSizeMb(e.target.value)}
                  />
                </label>
              </div>
            </div>
            <div className="video-list">
              {filteredVideos.length === 0 && (
                <div className="empty-state">
                  No videos match the current filters.
                </div>
              )}
              {filteredVideos.map((video) => (
                <button
                  key={video._id}
                  type="button"
                    className={`video-row ${
                      selectedVideo?._id === video._id ? 'video-row-selected' : ''
                    }`}
                    onClick={() => setSelectedVideoId(video._id)}
                >
                  <div className="video-row-main">
                    <div className="video-title">{video.title}</div>
                    <div className={statusBadgeClass(video.status)}>{video.status}</div>
                  </div>
                  <div className="video-row-meta">
                    <span>
                      Size: {(video.size / (1024 * 1024)).toFixed(1)} MB ·{' '}
                      {new Date(video.createdAt).toLocaleString()}
                    </span>
                    <span>
                      Sensitivity score:{' '}
                      {video.sensitivityScore !== undefined && video.sensitivityScore !== null
                        ? `${video.sensitivityScore}%`
                        : '—'}
                    </span>
                  </div>
                  <div className="progress-bar">
                    <div
                      className="progress-bar-inner"
                      style={{ width: `${video.processingProgress || 0}%` }}
                    />
                  </div>
                    <div className="video-row-actions">
                      <button
                        type="button"
                        className="link-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          api
                            .delete(`/videos/${video._id}`)
                            .then(() => {
                              setVideos((prev) => prev.filter((v) => v._id !== video._id));
                              if (selectedVideoId === video._id) {
                                setSelectedVideoId(null);
                              }
                            })
                            .catch(() => {
                              // could show a toast; ignore for now
                            });
                        }}
                      >
                        Delete
                      </button>
                    </div>
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <button
                type="button"
                className="primary-btn upload-inline-btn"
                onClick={() => setIsUploadOpen(true)}
                disabled={!user || user.role === 'viewer'}
              >
                {user?.role === 'viewer' ? 'Viewers cannot upload' : 'Upload video'}
              </button>
            </div>
            {!selectedVideo || !streamUrl ? (
              <div className="empty-state">Select a video from the list to start playback.</div>
            ) : (
              <>
                <video
                  key={selectedVideo._id}
                  src={streamUrl}
                  controls
                  className="video-player"
                />
                <div className="player-meta">
                  <div className="video-title-large">{selectedVideo.title}</div>
                  <div className="player-meta-row">
                    <span>Status:</span>
                    <span className={statusBadgeClass(selectedVideo.status)}>
                      {selectedVideo.status}
                    </span>
                  </div>
                  <div className="player-meta-row">
                    <span>Sensitivity score:</span>
                    <span>
                      {selectedVideo.sensitivityScore !== undefined &&
                        selectedVideo.sensitivityScore !== null
                        ? `${selectedVideo.sensitivityScore}%`
                        : 'Pending'}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </main>

      {isUploadOpen && (
        <div className="modal-backdrop" onClick={() => setIsUploadOpen(false)}>
          <div
            className="modal"
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div className="modal-header">
              <h2>Upload new video</h2>
              <button
                type="button"
                className="secondary-btn modal-close-btn"
                onClick={() => setIsUploadOpen(false)}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleUpload} className="upload-form">
              <div className="upload-grid">
                <label>
                  Title
                  <input
                    type="text"
                    placeholder="My demo video"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  Video file
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              {uploadError && <div className="error-text">{uploadError}</div>}
              <button
                type="submit"
                className="primary-btn"
                disabled={uploading || !user || user.role === 'viewer'}
              >
                {uploading ? 'Uploading...' : 'Start upload'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;


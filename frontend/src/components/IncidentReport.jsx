import { useState, useEffect } from 'react';
import { Upload, MapPin, ThumbsUp, Flag, Loader2, X, Trash2 } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { fetchHazards, createHazardReport, deleteHazardReport, flagHazardReport, verifyHazardReport, getCurrentPosition, SERVER_ORIGIN } from '../lib/api';

const HAZARD_TYPES = ['Flooding', 'Waterlogging', 'Landslide Risk', 'Road Blocked', 'Power Outage', 'Other'];

const FLAG_REASONS = [
  { value: 'misleading', label: 'Misleading information' },
  { value: 'fake', label: 'Fake / false report' },
  { value: 'duplicate', label: 'Duplicate report' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'other', label: 'Other' }
];

const reasonLabel = (value) => FLAG_REASONS.find((r) => r.value === value)?.label || value;

function IncidentReport({ user }) {
  const [reports, setReports] = useState([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [hazardType, setHazardType] = useState(HAZARD_TYPES[0]);
  const [newDesc, setNewDesc] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Flag / delete state
  const [flagOpenId, setFlagOpenId] = useState(null);
  const [flagReason, setFlagReason] = useState('misleading');
  const [flagNote, setFlagNote] = useState('');
  const [flagBusy, setFlagBusy] = useState(false);
  const [verifyBusyId, setVerifyBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null); // report waiting for the "Are you sure?" answer
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [cardError, setCardError] = useState(null); // { id, message } shown on the post itself
  const [actionMessage, setActionMessage] = useState('');

  const myId = user?.id || user?._id;
  const isAdmin = user?.role === 'admin';

  const loadReports = async () => {
    setLoadingReports(true);
    setLoadError('');
    try {
      const data = await fetchHazards();
      setReports(data);
    } catch (err) {
      setLoadError(err.message || 'Could not load reports.');
    } finally {
      setLoadingReports(false);
    }
  };

  useEffect(() => { loadReports(); }, []);

  const handleImageChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setSelectedImage(URL.createObjectURL(file));
    }
  };

  const handleRemoveImage = () => {
    setSelectedFile(null);
    setSelectedImage(null);
  };

  const handleAddReport = async (e) => {
    e.preventDefault();
    if (!newDesc || !newLocation) return;

    setSubmitting(true);
    setSubmitError('');

    try {
      // Get current location coordinates safely
      let coords = { lat: null, lng: null };
      try {
        coords = await getCurrentPosition();
      } catch (locationErr) {
        console.warn('Geolocation warning/fallback:', locationErr);
      }

      // Sends FormData through createHazardReport (handles Cloudinary file upload on server)
      const created = await createHazardReport({
        hazardType,
        description: newDesc,
        locationLabel: newLocation,
        latitude: coords.lat,
        longitude: coords.lng
      }, selectedFile);

      setReports([created, ...reports]);
      setNewDesc('');
      setNewLocation('');
      setSelectedImage(null);
      setSelectedFile(null);
    } catch (err) {
      setSubmitError(err.message || 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  // Verification is saved on the server, so the count is shared and survives refreshes.
  const handleVerify = async (id) => {
    setVerifyBusyId(id);
    setCardError(null);
    setActionMessage('');
    try {
      const result = await verifyHazardReport(id);
      setReports((prev) => prev.map((rep) => (
        rep._id === id
          ? { ...rep, verifyCount: result.verifyCount, verifiedByMe: result.verifiedByMe }
          : rep
      )));
    } catch (err) {
      setCardError({ id, message: `Verify failed: ${err.message || 'Could not verify this report.'}` });
    } finally {
      setVerifyBusyId(null);
    }
  };

  // reportedBy is an object when loaded from the feed, or a plain id right after posting
  const isOwner = (rep) => {
    const ownerId = rep.reportedBy?._id || rep.reportedBy;
    return Boolean(myId && ownerId && String(ownerId) === String(myId));
  };

  const openFlagForm = (id) => {
    setCardError(null);
    setActionMessage('');
    setFlagReason('misleading');
    setFlagNote('');
    setFlagOpenId(id);
  };

  const handleSubmitFlag = async (id) => {
    setFlagBusy(true);
    setCardError(null);
    try {
      await flagHazardReport(id, flagReason, flagNote);
      setReports((prev) => prev.map((rep) => (
        rep._id === id
          ? { ...rep, flaggedByMe: true, flagCount: (rep.flagCount || 0) + 1 }
          : rep
      )));
      setFlagOpenId(null);
      setActionMessage('Thanks — the report was flagged for admin review.');
    } catch (err) {
      if (err.status === 409) {
        setReports((prev) => prev.map((rep) => (rep._id === id ? { ...rep, flaggedByMe: true } : rep)));
        setFlagOpenId(null);
      }
      setCardError({ id, message: `Flag failed: ${err.message || 'Could not flag this report.'}` });
    } finally {
      setFlagBusy(false);
    }
  };

  // Clicking Delete only opens the popup; the real delete happens in confirmDelete.
  const handleDelete = (rep) => {
    setCardError(null);
    setDeleteTarget(rep);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const rep = deleteTarget;
    setDeleting(true);
    setActionMessage('');
    try {
      await deleteHazardReport(rep._id);
      setReports((prev) => prev.filter((r) => r._id !== rep._id));
      setActionMessage('Report deleted.');
    } catch (err) {
      setCardError({ id: rep._id, message: `Delete failed: ${err.message || 'Could not delete this report.'}` });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  // Helper function: Handles Cloudinary direct URLs seamlessly vs Local fallback paths
  const getImageUrl = (imgPath) => {
    if (!imgPath) return '';
    return imgPath.startsWith('http') ? imgPath : `${SERVER_ORIGIN}${imgPath}`;
  };

  return (
    <div className="glass">
      <h3 className="panel-title">
        <Upload size={20} /> Upload Ground Incident
      </h3>

      <form className="form" onSubmit={handleAddReport}>
        <div className="field">
          <select value={hazardType} onChange={(e) => setHazardType(e.target.value)}>
            {HAZARD_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <input
          type="text"
          placeholder="Exact Landmark / District Location"
          value={newLocation}
          onChange={(e) => setNewLocation(e.target.value)}
          className="input"
          required
        />
        <textarea
          placeholder="Describe ground conditions (water level, road status)..."
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          className="input"
          required
        />
        <div>
          <label className="label" style={{ display: 'block', margin: '0 0 0.5rem' }}>
            Upload Photo (Optional):
          </label>
          <input type="file" accept="image/*" onChange={handleImageChange} className="input" />
          {selectedImage && (
            <div className="preview">
              <img
                src={selectedImage}
                alt="Preview"
                className="photo"
                style={{ maxHeight: '180px' }}
              />
              <button
                type="button"
                onClick={handleRemoveImage}
                className="btn btn-alert remove-img"
                title="Remove photo"
              >
                <X size={16} />
              </button>
            </div>
          )}
        </div>

        {submitError && <div className="note note-error">{submitError}</div>}

        <button type="submit" className="btn btn-alert btn-block" disabled={submitting}>
          {submitting ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Uploading & Submitting...
            </>
          ) : 'Submit Alert'}
        </button>
      </form>

      <h4 className="subhead">Live Community Feed</h4>

      {loadingReports && <p className="muted">Loading reports...</p>}
      {loadError && <div className="note note-error">{loadError}</div>}
      {!loadingReports && reports.length === 0 && !loadError && (
        <p className="muted">No active reports yet — be the first to report ground conditions.</p>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this report?"
        message={
          deleteTarget && isAdmin && !isOwner(deleteTarget)
            ? "This will permanently remove another user's report. This cannot be undone."
            : 'This will permanently remove your report. This cannot be undone.'
        }
        confirmLabel="Yes, delete"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {actionError && <div className="note note-error">{actionError}</div>}
      {actionMessage && <p className="muted">{actionMessage}</p>}

      <div className="feed">
        {reports.map((rep) => {
          const imgPath = rep.imageUrl || rep.image;
          return (
            <div key={rep._id || `${rep.createdAt}-${rep.locationLabel}`} className="inset">
              <div className="feed-head">
                <span>
                  <MapPin size={16} /> {rep.locationLabel || 'Unspecified location'} · <small className="hazard-tag">{rep.hazardType}</small>
                </span>
                <small className="muted" style={{ fontWeight: 500 }}>{rep.createdAt ? new Date(rep.createdAt).toLocaleString() : ''}</small>
              </div>

              <p className="soft" style={{ margin: '0.5rem 0' }}>{rep.description}</p>

              {imgPath && (
                <img
                  src={getImageUrl(imgPath)}
                  alt="Reported hazard"
                  className="photo"
                  style={{ maxHeight: '220px', marginBottom: '0.5rem' }}
                />
              )}

              <div className="feed-foot">
                <small className="posted-by" style={{ marginTop: 0 }}>Reported by: {rep.reportedBy?.name || 'Anonymous'}</small>
                <div className="row-actions">
                  <button
                    onClick={() => handleVerify(rep._id)}
                    className={rep.verifiedByMe ? 'chip ok-solid' : 'chip'}
                    disabled={verifyBusyId === rep._id || isOwner(rep)}
                    title={isOwner(rep) ? 'You cannot verify your own report' : ''}
                  >
                    <ThumbsUp size={14} /> {rep.verifiedByMe ? 'Verified' : 'Verify'} ({rep.verifyCount || 0})
                  </button>
                  {/* Everyone except admins and the poster can flag */}
                  {!isAdmin && !isOwner(rep) && (
                    <button
                      onClick={() => openFlagForm(rep._id)}
                      className="chip bad"
                      disabled={rep.flaggedByMe}
                    >
                      <Flag size={14} /> {rep.flaggedByMe ? 'Flagged' : 'Flag'}
                    </button>
                  )}
                  {/* Admin can delete any report; posters can delete their own */}
                  {(isAdmin || isOwner(rep)) && (
                    <button onClick={() => handleDelete(rep)} className="chip bad">
                      <Trash2 size={14} /> Delete
                    </button>
                  )}
                </div>
              </div>

              {cardError?.id === rep._id && (
                <div className="note note-error" style={{ marginTop: '0.5rem' }}>{cardError.message}</div>
              )}

              {rep.flagCount > 0 && (
                <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.82rem' }}>
                  ⚠ Flagged {rep.flagCount} time{rep.flagCount > 1 ? 's' : ''} — this report may be misleading.
                </p>
              )}

              {/* Admin-only: see why people flagged it */}
              {isAdmin && Array.isArray(rep.flags) && rep.flags.length > 0 && (
                <ul className="muted" style={{ margin: '0.4rem 0 0', paddingLeft: '1.2rem', fontSize: '0.82rem' }}>
                  {rep.flags.map((f, i) => (
                    <li key={i}>
                      {reasonLabel(f.reason)}{f.note ? ` — "${f.note}"` : ''}
                    </li>
                  ))}
                </ul>
              )}

              {flagOpenId === rep._id && (
                <div style={{ marginTop: '0.6rem', display: 'grid', gap: '0.5rem' }}>
                  <select value={flagReason} onChange={(e) => setFlagReason(e.target.value)}>
                    {FLAG_REASONS.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="input"
                    placeholder="Add details (optional)"
                    maxLength={300}
                    value={flagNote}
                    onChange={(e) => setFlagNote(e.target.value)}
                  />
                  <div className="row-actions">
                    <button
                      className="chip bad"
                      onClick={() => handleSubmitFlag(rep._id)}
                      disabled={flagBusy}
                    >
                      {flagBusy ? 'Submitting...' : 'Submit flag'}
                    </button>
                    <button className="chip" onClick={() => setFlagOpenId(null)} disabled={flagBusy}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default IncidentReport;
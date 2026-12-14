import { useEffect, useState } from 'react';
import { Flag, MapPin, Trash2, Check } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { fetchFlaggedHazards, deleteHazardReport, dismissHazardFlags, SERVER_ORIGIN } from '../lib/api';

const REASON_LABELS = {
  misleading: 'Misleading information',
  fake: 'Fake / false report',
  duplicate: 'Duplicate report',
  inappropriate: 'Inappropriate content',
  other: 'Other'
};

const getImageUrl = (imgPath) => {
  if (!imgPath) return '';
  return imgPath.startsWith('http') ? imgPath : `${SERVER_ORIGIN}${imgPath}`;
};

// Admin-only moderation queue: reports that users flagged and nobody has reviewed yet.
function FlaggedReports({ onCountChange }) {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cardError, setCardError] = useState(null); // { id, message }
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null); // report waiting for the "Are you sure?" answer

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchFlaggedHazards();
      setReports(data);
      if (onCountChange) onCountChange(data.length);
    } catch (err) {
      setError(err.message || 'Could not load flagged reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const removeFromList = (id) => {
    const next = reports.filter((r) => r._id !== id);
    setReports(next);
    if (onCountChange) onCountChange(next.length);
  };

  // Clicking Delete only opens the popup; the real delete happens in confirmDelete.
  const handleDelete = (rep) => {
    setCardError(null);
    setDeleteTarget(rep);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const rep = deleteTarget;
    setBusyId(rep._id);
    try {
      await deleteHazardReport(rep._id);
      removeFromList(rep._id);
    } catch (err) {
      setCardError({ id: rep._id, message: `Delete failed: ${err.message}` });
    } finally {
      setBusyId(null);
      setDeleteTarget(null);
    }
  };

  const handleDismiss = async (rep) => {
    setBusyId(rep._id);
    setCardError(null);
    try {
      await dismissHazardFlags(rep._id);
      removeFromList(rep._id);
    } catch (err) {
      setCardError({ id: rep._id, message: `Dismiss failed: ${err.message}` });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="glass">
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this flagged report?"
        message="This will permanently remove the report and its photo. This cannot be undone."
        confirmLabel="Yes, delete"
        busy={Boolean(deleteTarget) && busyId === deleteTarget._id}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <h3 className="panel-title"><Flag size={20} /> Flagged Reports</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        Reports that users flagged. Delete the ones that are misleading or fake, or dismiss the flags if the report is fine.
      </p>

      {loading && <p className="muted">Loading flagged reports...</p>}
      {error && <div className="note note-error">{error}</div>}
      {!loading && !error && reports.length === 0 && (
        <p className="muted">Nothing to review — no flagged reports right now. ✅</p>
      )}

      <div className="feed">
        {reports.map((rep) => {
          const imgPath = rep.imageUrl || rep.image;
          return (
            <div key={rep._id} className="inset">
              <div className="feed-head">
                <span>
                  <MapPin size={16} /> {rep.locationLabel || 'Unspecified location'} · <small className="hazard-tag">{rep.hazardType}</small>
                </span>
                <small className="muted" style={{ fontWeight: 500 }}>
                  {rep.createdAt ? new Date(rep.createdAt).toLocaleString() : ''}
                </small>
              </div>

              <p className="soft" style={{ margin: '0.5rem 0' }}>{rep.description}</p>

              {imgPath && (
                <img
                  src={getImageUrl(imgPath)}
                  alt="Reported hazard"
                  className="photo"
                  style={{ maxHeight: '200px', marginBottom: '0.5rem' }}
                />
              )}

              <small className="posted-by" style={{ marginTop: 0 }}>
                Reported by: {rep.reportedBy?.name || 'Anonymous'}
              </small>

              <p style={{ margin: '0.6rem 0 0.2rem', fontWeight: 700 }}>
                ⚠ Flagged {rep.flagCount} time{rep.flagCount > 1 ? 's' : ''}
              </p>
              <ul className="muted" style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.85rem' }}>
                {(rep.flags || []).map((f, i) => (
                  <li key={i}>
                    {REASON_LABELS[f.reason] || f.reason}
                    {f.note ? ` — "${f.note}"` : ''}
                    {f.user?.name ? ` (by ${f.user.name})` : ''}
                  </li>
                ))}
              </ul>

              {cardError?.id === rep._id && (
                <div className="note note-error" style={{ marginTop: '0.5rem' }}>{cardError.message}</div>
              )}

              <div className="row-actions" style={{ marginTop: '0.7rem' }}>
                <button className="chip bad" onClick={() => handleDelete(rep)} disabled={busyId === rep._id}>
                  <Trash2 size={14} /> Delete post
                </button>
                <button className="chip ok" onClick={() => handleDismiss(rep)} disabled={busyId === rep._id}>
                  <Check size={14} /> Dismiss flags (keep post)
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default FlaggedReports;
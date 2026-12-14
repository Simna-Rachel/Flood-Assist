import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Trash2, Loader2 } from 'lucide-react';

// A small "Are you sure?" popup shown in the middle of the screen.
// Used instead of the browser's plain confirm() box, which shows "localhost says...".
//
// Props: open, title, message, confirmLabel, cancelLabel, busy, onConfirm, onCancel
function ConfirmDialog({
  open,
  title = 'Are you sure?',
  message = '',
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  busy = false,
  onConfirm,
  onCancel
}) {
  // Press Escape to cancel
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  // Rendered into <body> so it always covers the whole screen, even inside glass panels
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      onClick={() => { if (!busy) onCancel(); }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 5000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        background: 'rgba(0, 20, 50, 0.62)',
        backdropFilter: 'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)'
      }}
    >
      <div
        className="glass"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '420px', textAlign: 'center' }}
      >
        <div
          style={{
            width: 54, height: 54, margin: '0 auto 0.8rem', borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(229, 56, 76, 0.22)', border: '1px solid rgba(255, 150, 160, 0.7)'
          }}
        >
          <Trash2 size={26} />
        </div>

        <h3 id="confirm-title" style={{ margin: '0 0 0.5rem' }}>{title}</h3>
        {message && <p className="muted" style={{ margin: '0 0 1.2rem' }}>{message}</p>}

        <div style={{ display: 'flex', gap: '0.7rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sea" onClick={onCancel} disabled={busy} autoFocus>
            {cancelLabel}
          </button>
          <button type="button" className="btn btn-alert" onClick={onConfirm} disabled={busy}>
            {busy ? <><Loader2 size={16} className="spin" /> Deleting...</> : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default ConfirmDialog;
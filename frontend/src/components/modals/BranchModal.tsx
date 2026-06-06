import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { Branch } from '../../types';
import { useAuth } from '../../context/AuthContext';

interface BranchModalProps {
  branch: Branch;
  onClose: () => void;
  onUpdate: (id: string, name: string, description?: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const BranchModal = ({ branch: initial, onClose, onUpdate, onDelete }: BranchModalProps) => {
  const { user } = useAuth();
  const isAdmin = user?.isAdmin ?? false;

  const [branch, setBranch] = useState(initial);
  const [editing, setEditing]     = useState(false);
  const [editName, setEditName]   = useState(branch.name);
  const [editDesc, setEditDesc]   = useState(branch.description ?? '');
  const [saving, setSaving]       = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleSave = async () => {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      await onUpdate(branch.id, editName.trim(), editDesc.trim() || undefined);
      setBranch(prev => ({ ...prev, name: editName.trim(), description: editDesc.trim() || null }));
      setEditing(false);
    } finally { setSaving(false); }
  };

  const handleDelete = async () => {
    setDeleteError('');
    try {
      await onDelete(branch.id);
      onClose();
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 409) {
        setDeleteError('Impossible de supprimer : cette branche contient des idées.');
      } else {
        setDeleteError('Erreur lors de la suppression.');
      }
    }
  };

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div className="modal-animate" style={modalStyle} onClick={e => e.stopPropagation()}>

        <div style={headerStyle}>
          <div style={{ flex: 1 }}>
            <span style={badgeStyle}>🌿 Branche</span>
            {editing ? (
              <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <input
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  style={editInputStyle}
                  placeholder="Nom"
                  autoFocus
                />
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={handleSave} disabled={saving} style={saveBtnStyle}>
                    {saving ? '...' : 'Enregistrer'}
                  </button>
                  <button onClick={() => setEditing(false)} style={cancelBtnStyle}>Annuler</button>
                </div>
              </div>
            ) : (
              <h2 style={{ fontSize: '18px', marginTop: '8px' }}>{branch.name}</h2>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {isAdmin && !editing && (
              <button
                onClick={() => { setEditName(branch.name); setEditDesc(branch.description ?? ''); setEditing(true); }}
                title="Modifier"
                style={editBtnStyle}
              >
                <Pencil size={14} />
              </button>
            )}
            {isAdmin && (
              <button onClick={handleDelete} title="Supprimer" style={deleteBtnStyle}>
                <Trash2 size={14} />
              </button>
            )}
            <button onClick={onClose} style={closeBtnStyle}>✕</button>
          </div>
        </div>

        {editing ? (
          <textarea
            value={editDesc}
            onChange={e => setEditDesc(e.target.value)}
            rows={4}
            style={{ ...editInputStyle, resize: 'vertical' }}
            placeholder="Description (optionnelle)"
          />
        ) : (
          <p style={{ color: '#aaa', fontSize: '14px', lineHeight: 1.6 }}>
            {branch.description || <em style={{ color: '#666' }}>Aucune description.</em>}
          </p>
        )}

        {deleteError && (
          <p style={{ color: '#e57373', fontSize: '13px', marginTop: '12px' }}>{deleteError}</p>
        )}

        <div style={{ marginTop: '16px', borderTop: '1px solid #0f3460', paddingTop: '12px' }}>
          <span style={{ fontSize: '12px', color: '#666' }}>
            {branch.ideaCount} idée{branch.ideaCount !== 1 ? 's' : ''}
          </span>
        </div>

      </div>
    </div>
  );
};

const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
  display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000,
};
const modalStyle: React.CSSProperties = {
  background: 'var(--bg-panel)', borderRadius: 'var(--radius-lg)', padding: '24px',
  width: '440px', maxWidth: '95vw', maxHeight: '80vh', overflowY: 'auto',
  color: 'var(--text-primary)', boxShadow: 'var(--shadow-modal)',
};
const headerStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
  marginBottom: '16px', gap: '12px',
};
const badgeStyle: React.CSSProperties = {
  padding: '3px 10px', borderRadius: '12px', fontSize: '11px',
  background: '#7aaa50', color: '#1a2010',
};
const editBtnStyle: React.CSSProperties = {
  width: '28px', height: '28px', background: 'var(--bg-card)', border: '1px solid var(--border)',
  borderRadius: '6px', color: 'var(--text-secondary)', cursor: 'pointer', padding: '0',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
const deleteBtnStyle: React.CSSProperties = {
  width: '28px', height: '28px', background: 'rgba(229,57,53,0.15)', border: '1px solid #e53935',
  borderRadius: '6px', color: '#e57373', cursor: 'pointer', padding: '0',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
const closeBtnStyle: React.CSSProperties = { background: 'none', border: 'none', color: '#888', fontSize: '18px', cursor: 'pointer' };
const editInputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 10px', background: '#1a1a2e', border: '1px solid #0f3460',
  borderRadius: '6px', color: '#e0e0e0', fontSize: '14px', boxSizing: 'border-box',
};
const saveBtnStyle: React.CSSProperties = {
  padding: '5px 14px', background: '#0f3460', color: '#fff',
  border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '12px',
};
const cancelBtnStyle: React.CSSProperties = {
  padding: '5px 14px', background: 'transparent', color: '#888',
  border: '1px solid #0f3460', borderRadius: '6px', cursor: 'pointer', fontSize: '12px',
};

export default BranchModal;

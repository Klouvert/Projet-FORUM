import { useState } from 'react';

interface CreateTrunkValueModalProps {
  onClose: () => void;
  onSubmit: (name: string, description: string) => Promise<void>;
}

const CreateTrunkValueModal = ({ onClose, onSubmit }: CreateTrunkValueModalProps) => {
  const [name, setName]       = useState('');
  const [desc, setDesc]       = useState('');
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState('');

  const handleSubmit = async () => {
    if (!name.trim()) { setError('Le nom est requis.'); return; }
    setSaving(true);
    setError('');
    try {
      await onSubmit(name.trim(), desc.trim());
      onClose();
    } catch {
      setError('Erreur lors de la création.');
    } finally { setSaving(false); }
  };

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div className="modal-animate" style={modalStyle} onClick={e => e.stopPropagation()}>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ fontSize: '17px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={badgeStyle}>🌱</span> Nouvelle valeur du tronc
          </h2>
          <button onClick={onClose} style={closeBtnStyle}>✕</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={labelStyle}>Nom *</label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="ex: Justice, Liberté…"
              style={inputStyle}
              autoFocus
              maxLength={100}
              onKeyDown={e => { if (e.key === 'Enter') handleSubmit(); }}
            />
          </div>

          <div>
            <label style={labelStyle}>Description</label>
            <textarea
              value={desc}
              onChange={e => setDesc(e.target.value)}
              placeholder="Définissez cette valeur en une ou deux phrases."
              rows={3}
              style={{ ...inputStyle, resize: 'vertical' }}
              maxLength={500}
            />
          </div>

          {error && <p style={{ color: '#e57373', fontSize: '12px' }}>{error}</p>}

          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '4px' }}>
            <button onClick={onClose} style={cancelBtnStyle}>Annuler</button>
            <button onClick={handleSubmit} disabled={saving || !name.trim()} style={submitBtnStyle}>
              {saving ? 'Création…' : 'Créer la valeur'}
            </button>
          </div>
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
  width: '420px', maxWidth: '95vw', color: 'var(--text-primary)', boxShadow: 'var(--shadow-modal)',
};
const badgeStyle: React.CSSProperties = {
  padding: '3px 8px', borderRadius: '12px', fontSize: '13px',
  background: '#f5a623', color: '#1a1000',
};
const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '6px',
  textTransform: 'uppercase', letterSpacing: '0.5px',
};
const inputStyle: React.CSSProperties = {
  width: '100%', padding: '9px 12px', background: 'var(--bg-card)',
  border: '1px solid var(--border)', borderRadius: '6px', color: 'var(--text-primary)',
  fontSize: '14px', boxSizing: 'border-box',
};
const closeBtnStyle: React.CSSProperties = { background: 'none', border: 'none', color: '#888', fontSize: '18px', cursor: 'pointer' };
const cancelBtnStyle: React.CSSProperties = {
  padding: '8px 18px', background: 'transparent', color: '#888',
  border: '1px solid var(--border)', borderRadius: '6px', cursor: 'pointer', fontSize: '13px',
};
const submitBtnStyle: React.CSSProperties = {
  padding: '8px 20px', background: '#f5a623', color: '#1a1000',
  border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
};

export default CreateTrunkValueModal;

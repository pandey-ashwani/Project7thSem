import React, { useState, useEffect } from 'react';
import Modal from '../Modal';
import { MapPin, Building2, AlertTriangle, Info } from 'lucide-react';
import './trends.css';

const STATUS_OPTIONS = [
  { value: 'investigation_required', label: 'Requires attention' },
  { value: 'verified_outbreak', label: 'Officially verified by health authority' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' }
];

const mapSeverity = (riskLevel) => {
  const r = (riskLevel || 'low').toLowerCase();
  if (r === 'critical' || r === 'high') return { key: 'high', label: 'High' };
  if (r === 'moderate') return { key: 'moderate', label: 'Moderate' };
  return { key: 'low', label: 'Low' };
};

const AlertDetails = ({ alert, isOpen, onClose, onUpdateStatus }) => {
  const [stage, setStage] = useState('investigation_required');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (alert) {
      setStage(
        alert.classificationStage === 'statistical_anomaly'
          ? 'investigation_required'
          : alert.classificationStage || 'investigation_required'
      );
      setNotes(alert.reviewNotes || '');
    }
  }, [alert]);

  if (!alert) return null;

  const sev = mapSeverity(alert.riskLevel);
  const locationText = [alert.affectedRegion?.district, alert.affectedRegion?.state]
    .filter(Boolean)
    .join(', ') || 'Multiple areas';

  const handleSave = async (e) => {
    e.preventDefault();
    if (!onUpdateStatus || !alert._id) return;
    try {
      setSaving(true);
      await onUpdateStatus(alert._id, { classificationStage: stage, reviewNotes: notes });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={alert.title} maxWidth="660px">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.86rem', color: 'var(--slate-600)' }}>
            <MapPin size={15} color="var(--primary)" />
            <span><strong>Location:</strong> {locationText}</span>
          </div>
          <span className={`severity-badge severity-${sev.key}`}>
            <AlertTriangle size={12} /> {sev.label} Severity
          </span>
        </div>

        <p style={{ fontSize: '0.88rem', color: 'var(--slate-700)', margin: 0 }}>
          {alert.summary}
        </p>

        <div className="warning-meta-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div>
            <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.73rem' }}>Reported Cases (7d)</span>
            <strong style={{ fontSize: '1.05rem', color: 'var(--slate-900)' }}>{alert.metrics?.currentCaseCount ?? 0}</strong>
          </div>
          <div>
            <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.73rem' }}>Historical Weekly Avg</span>
            <strong style={{ fontSize: '1.05rem', color: 'var(--slate-900)' }}>{alert.metrics?.historicalBaseline ?? 0}</strong>
          </div>
          <div>
            <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.73rem' }}>Reporting Hospitals</span>
            <strong style={{ fontSize: '1.05rem', color: 'var(--slate-900)' }}>
              {alert.metrics?.affectedHospitalsCount ?? alert.reportingHospitals?.length ?? 0}
            </strong>
          </div>
        </div>

        <div style={{
          background: '#eff6ff',
          border: '1px solid #bfdbfe',
          borderRadius: '8px',
          padding: '0.65rem 0.85rem',
          fontSize: '0.8rem',
          color: '#1e40af',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem'
        }}>
          <Info size={16} style={{ flexShrink: 0 }} />
          <span>
            This alert highlights an unusual increase in reported cases for review and does not automatically confirm an outbreak.
          </span>
        </div>

        {(alert.reportingHospitals || []).length > 0 && (
          <div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--slate-800)', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Building2 size={15} color="var(--primary)" /> Hospitals Reporting Cases
            </div>
            <div className="table-container">
              <table className="table-modern" style={{ minWidth: '100%' }}>
                <thead>
                  <tr>
                    <th>Hospital</th>
                    <th>District</th>
                    <th>Recent Cases (7d)</th>
                    <th>Historical Weekly Avg</th>
                  </tr>
                </thead>
                <tbody>
                  {alert.reportingHospitals.map((h, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 600 }}>{h.hospital}</td>
                      <td>{h.district}</td>
                      <td><strong>{h.currentCases}</strong></td>
                      <td>{h.historicalBaseline}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {alert._id && onUpdateStatus && (
          <form onSubmit={handleSave} style={{ borderTop: '1px solid var(--slate-200)', paddingTop: '0.9rem' }}>
            <div className="form-row-2">
              <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                <label className="form-label" style={{ fontSize: '0.78rem' }}>Status</label>
                <select
                  className="form-control"
                  style={{ padding: '0.48rem 2rem 0.48rem 0.75rem', fontSize: '0.84rem' }}
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                <label className="form-label" style={{ fontSize: '0.78rem' }}>Notes (Optional)</label>
                <input
                  type="text"
                  className="form-control"
                  style={{ padding: '0.48rem 0.75rem', fontSize: '0.84rem' }}
                  placeholder="Add review or follow-up note..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem' }} onClick={onClose}>
                Close
              </button>
              <button type="submit" className="btn btn-primary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem' }} disabled={saving}>
                {saving ? 'Saving...' : 'Update Status'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};

export default AlertDetails;

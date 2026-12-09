import React from 'react';
import { AlertTriangle, MapPin, Building2, Calendar, Eye } from 'lucide-react';
import './trends.css';

const mapSeverity = (riskLevel) => {
  const r = (riskLevel || 'low').toLowerCase();
  if (r === 'critical' || r === 'high') return { key: 'high', label: 'High' };
  if (r === 'moderate') return { key: 'moderate', label: 'Moderate' };
  return { key: 'low', label: 'Low' };
};

const mapStatusLabel = (stage) => {
  switch (stage) {
    case 'verified_outbreak':
      return 'Verified by health authority';
    case 'resolved':
      return 'Resolved';
    case 'dismissed':
      return 'Dismissed';
    default:
      return 'Requires attention';
  }
};

const EarlyWarningCard = ({ alert, onInspect }) => {
  if (!alert) return null;

  const sev = mapSeverity(alert.riskLevel);
  const statusLabel = mapStatusLabel(alert.classificationStage);
  const locationText = [alert.affectedRegion?.district, alert.affectedRegion?.state]
    .filter(Boolean)
    .join(', ') || 'Multiple areas';

  const reportedCases = alert.metrics?.currentCaseCount ?? 0;
  const hospitalsCount = alert.metrics?.affectedHospitalsCount ?? alert.reportingHospitals?.length ?? 0;
  const histAvg = alert.metrics?.historicalBaseline ?? 0;

  return (
    <div className={`warning-card severity-border-${sev.key}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
        <div>
          <h4 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--slate-900)', margin: '0 0 0.25rem 0' }}>
            {alert.title}
          </h4>
          <div style={{ fontSize: '0.82rem', color: 'var(--slate-600)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <MapPin size={14} color="var(--primary)" />
            <span>{locationText}</span>
          </div>
        </div>

        <span className={`severity-badge severity-${sev.key}`}>
          <AlertTriangle size={12} /> {sev.label}
        </span>
      </div>

      <div className="warning-meta-grid">
        <div>
          <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.73rem' }}>Reported cases (7d)</span>
          <strong style={{ color: 'var(--slate-900)' }}>{reportedCases}</strong>
        </div>
        <div>
          <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.73rem' }}>Historical weekly avg</span>
          <strong style={{ color: 'var(--slate-900)' }}>{histAvg}</strong>
        </div>
        <div>
          <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.73rem' }}>Hospitals reporting</span>
          <strong style={{ color: 'var(--slate-900)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
            <Building2 size={13} color="var(--slate-500)" /> {hospitalsCount}
          </strong>
        </div>
        <div>
          <span style={{ color: 'var(--slate-500)', display: 'block', fontSize: '0.73rem' }}>Status</span>
          <strong style={{ color: '#92400e' }}>{statusLabel}</strong>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.35rem', borderTop: '1px solid var(--slate-100)' }}>
        <span style={{ fontSize: '0.76rem', color: 'var(--slate-500)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
          <Calendar size={13} />
          {new Date(alert.detectionDate).toLocaleDateString()}
        </span>

        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: '0.38rem 0.78rem', fontSize: '0.78rem' }}
          onClick={() => onInspect(alert)}
        >
          <Eye size={14} /> View Details
        </button>
      </div>
    </div>
  );
};

export default EarlyWarningCard;

import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { Building2, MapPin } from 'lucide-react';
import './trends.css';

const HospitalComparisonChart = ({
  hospitalAnalysis,
  communityAnalysis,
  filterOptions = {},
  filters = {},
  onFilterChange
}) => {
  const hospitals = hospitalAnalysis?.hospitals || [];
  const communities = communityAnalysis?.communities || [];

  const chartData = hospitals.slice(0, 8).map((h) => ({
    name: h.hospital.length > 18 ? `${h.hospital.slice(0, 16)}…` : h.hospital,
    recentCases: h.currentCases7d,
    historicalAvg: h.historicalWeeklyBaseline
  }));

  return (
    <div className="card-modern" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
        <div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--slate-900)', margin: '0 0 0.2rem 0' }}>
            Hospital & Community Trends
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--slate-500)', margin: 0 }}>
            Identify which connected hospitals and geographical communities are reporting unusual increases
          </p>
        </div>

        {/* Simple filters for District, Hospital, Community */}
        <div className="trend-controls-row">
          <div className="trend-control-field">
            <label className="trend-control-label">District</label>
            <select
              className="trend-select"
              value={filters.district || 'all'}
              onChange={(e) => onFilterChange({ district: e.target.value, hospital: 'all', village: 'all' })}
            >
              <option value="all">All Districts</option>
              {(filterOptions.districts || []).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div className="trend-control-field">
            <label className="trend-control-label">Hospital</label>
            <select
              className="trend-select"
              value={filters.hospital || 'all'}
              onChange={(e) => onFilterChange({ hospital: e.target.value })}
            >
              <option value="all">All Hospitals</option>
              {(filterOptions.hospitals || []).map((h) => (
                <option key={h} value={h}>{h}</option>
              ))}
            </select>
          </div>

          <div className="trend-control-field">
            <label className="trend-control-label">Community / Village</label>
            <select
              className="trend-select"
              value={filters.village || 'all'}
              onChange={(e) => onFilterChange({ village: e.target.value })}
            >
              <option value="all">All Communities</option>
              {(filterOptions.villages || []).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Clean Bar Chart comparing Hospital Cases vs Historical Weekly Average */}
      <div style={{ height: '250px', width: '100%' }}>
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#0f172a', color: '#fff', borderRadius: '8px', border: 'none', fontSize: '12px' }} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="historicalAvg" name="Historical Weekly Avg" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
              <Bar dataKey="recentCases" name="Cases This Week" fill="#0284c7" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--slate-400)', fontSize: '0.85rem' }}>
            No hospital records match the selected filter.
          </div>
        )}
      </div>

      {/* Hospitals & Communities Tables */}
      <div className="trend-grid-2">
        <div>
          <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--slate-800)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Building2 size={16} color="var(--primary)" /> Connected Hospitals
          </h4>
          <div className="table-container">
            <table className="table-modern" style={{ minWidth: '100%' }}>
              <thead>
                <tr>
                  <th>Hospital</th>
                  <th>Location</th>
                  <th>This Week</th>
                  <th>Hist. Avg</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {hospitals.slice(0, 8).map((h) => (
                  <tr key={h.hospital}>
                    <td style={{ fontWeight: 600, color: 'var(--slate-900)' }}>{h.hospital}</td>
                    <td>{h.district}</td>
                    <td><strong>{h.currentCases7d}</strong></td>
                    <td>{h.historicalWeeklyBaseline}</td>
                    <td>
                      {h.isElevated ? (
                        <span className="severity-badge severity-high">Increasing</span>
                      ) : (
                        <span className="badge badge-secondary">Normal</span>
                      )}
                    </td>
                  </tr>
                ))}
                {hospitals.length === 0 && (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', color: 'var(--slate-400)', padding: '1.5rem' }}>
                      No hospitals found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--slate-800)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <MapPin size={16} color="var(--secondary)" /> Geographical Areas & Communities
          </h4>
          <div className="table-container">
            <table className="table-modern" style={{ minWidth: '100%' }}>
              <thead>
                <tr>
                  <th>Area / Community</th>
                  <th>Main Condition</th>
                  <th>This Week</th>
                  <th>Hist. Avg</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {communities.slice(0, 8).map((c) => (
                  <tr key={`${c.state}-${c.district}-${c.community}`}>
                    <td style={{ fontWeight: 600, color: 'var(--slate-900)' }}>
                      {c.community}
                      <div style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--slate-500)' }}>
                        {c.district}, {c.state}
                      </div>
                    </td>
                    <td>{c.primaryDisease.replace(/^Syndromic:\s*/i, '')}</td>
                    <td><strong>{c.recentCases7d}</strong></td>
                    <td>{c.historicalWeeklyBaseline}</td>
                    <td>
                      {c.abnormalPattern ? (
                        <span className="severity-badge severity-moderate">Requires attention</span>
                      ) : (
                        <span className="badge badge-secondary">Normal</span>
                      )}
                    </td>
                  </tr>
                ))}
                {communities.length === 0 && (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', color: 'var(--slate-400)', padding: '1.5rem' }}>
                      No community data found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HospitalComparisonChart;

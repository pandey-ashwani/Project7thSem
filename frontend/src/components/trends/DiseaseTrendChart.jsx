import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import './trends.css';

const DiseaseTrendChart = ({
  diseaseAnalysis,
  diseaseOptions = [],
  selectedDisease = 'all',
  startDate = '',
  endDate = '',
  onFilterChange
}) => {
  const diseases = diseaseAnalysis?.diseases || [];
  const activeDiseaseObj =
    selectedDisease && selectedDisease !== 'all'
      ? diseases.find((d) => d.disease.toLowerCase() === selectedDisease.toLowerCase())
      : null;

  const rawDaily = activeDiseaseObj
    ? activeDiseaseObj.dailySeries || []
    : diseaseAnalysis?.timeSeries?.daily || [];

  const chartData = rawDaily.slice(-30);

  const direction = activeDiseaseObj
    ? activeDiseaseObj.trendDirection || (activeDiseaseObj.anomalyDetected ? 'increasing' : 'stable')
    : diseaseAnalysis?.overallTrendDirection || 'stable';

  const statusConfig = {
    increasing: { label: 'Cases Increasing', icon: TrendingUp, cls: 'trend-status-increasing' },
    decreasing: { label: 'Cases Decreasing', icon: TrendingDown, cls: 'trend-status-decreasing' },
    stable: { label: 'Cases Stable', icon: Minus, cls: 'trend-status-stable' }
  }[direction] || { label: 'Cases Stable', icon: Minus, cls: 'trend-status-stable' };

  const StatusIcon = statusConfig.icon;
  const increasingDiseases = diseases.filter((d) => d.trendDirection === 'increasing' || d.anomalyDetected);

  return (
    <div className="card-modern" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem', marginBottom: '0.25rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--slate-900)', margin: 0 }}>
              {activeDiseaseObj ? `${activeDiseaseObj.disease} — Cases Over Time` : 'Disease Cases Over Time'}
            </h3>
            <span className={`trend-status-pill ${statusConfig.cls}`}>
              <StatusIcon size={13} /> {statusConfig.label}
            </span>
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--slate-500)', margin: 0 }}>
            Daily reported cases across connected hospitals {activeDiseaseObj ? `compared with historical average (${activeDiseaseObj.historicalAverageDaily}/day)` : ''}
          </p>
        </div>

        {/* Disease & Date Range Controls */}
        <div className="trend-controls-row">
          <div className="trend-control-field">
            <label className="trend-control-label">Disease</label>
            <select
              className="trend-select"
              value={selectedDisease}
              onChange={(e) => onFilterChange({ disease: e.target.value })}
            >
              <option value="all">All Diseases</option>
              {diseaseOptions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div className="trend-control-field" style={{ minWidth: '140px' }}>
            <label className="trend-control-label">From Date</label>
            <input
              type="date"
              className="trend-input"
              value={startDate}
              onChange={(e) => onFilterChange({ startDate: e.target.value })}
            />
          </div>

          <div className="trend-control-field" style={{ minWidth: '140px' }}>
            <label className="trend-control-label">To Date</label>
            <input
              type="date"
              className="trend-input"
              value={endDate}
              onChange={(e) => onFilterChange({ endDate: e.target.value })}
            />
          </div>
        </div>
      </div>

      {/* Interactive Line Chart */}
      <div style={{ height: '290px', width: '100%' }}>
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{ background: '#0f172a', color: '#fff', borderRadius: '8px', border: 'none', fontSize: '12px' }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="cases"
                name="Reported Cases"
                stroke="#0284c7"
                strokeWidth={2.5}
                dot={{ r: 2.5 }}
                activeDot={{ r: 5 }}
              />
              {activeDiseaseObj && (
                <Line
                  type="monotone"
                  dataKey="baseline"
                  name="Historical Daily Average"
                  stroke="#94a3b8"
                  strokeDasharray="5 5"
                  strokeWidth={1.8}
                  dot={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--slate-400)', fontSize: '0.86rem' }}>
            No cases recorded in the selected date range.
          </div>
        )}
      </div>

      {/* Quick answer to "Which diseases are increasing?" */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--slate-100)' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--slate-600)' }}>
          Diseases showing an increase:
        </span>
        {increasingDiseases.length > 0 ? (
          increasingDiseases.map((d) => (
            <button
              key={d.disease}
              type="button"
              onClick={() => onFilterChange({ disease: selectedDisease === d.disease ? 'all' : d.disease })}
              className="trend-status-pill trend-status-increasing"
              style={{
                cursor: 'pointer',
                outline: selectedDisease === d.disease ? '2px solid #b91c1c' : 'none'
              }}
            >
              {d.disease.replace(/^Syndromic:\s*/i, '')} ({d.weeklyCases} this week vs {d.historicalAverageWeekly} avg)
            </button>
          ))
        ) : (
          <span style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
            None in the selected range.
          </span>
        )}
      </div>
    </div>
  );
};

export default DiseaseTrendChart;

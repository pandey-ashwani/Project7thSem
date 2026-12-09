import React, { useState, useEffect, useCallback } from 'react';
import superAdminApi from '../../api/superAdminApi';
import StatCard from '../StatCard';
import LoadingState from '../LoadingState';
import EmptyState from '../EmptyState';
import EarlyWarningCard from './EarlyWarningCard';
import AlertDetails from './AlertDetails';
import DiseaseTrendChart from './DiseaseTrendChart';
import HospitalComparisonChart from './HospitalComparisonChart';
import {
  Activity,
  Building2,
  TrendingUp,
  MapPin,
  AlertTriangle,
  RefreshCw,
  RotateCcw,
  ShieldAlert
} from 'lucide-react';
import './trends.css';

const DEFAULT_FILTERS = {
  district: 'all',
  hospital: 'all',
  village: 'all',
  disease: 'all',
  startDate: '',
  endDate: ''
};

const DiseaseTrendSection = () => {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [selectedAlert, setSelectedAlert] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');

  const loadTrends = useCallback(async (activeFilters, isRefresh = false) => {
    try {
      setError('');
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const params = {};
      Object.entries(activeFilters).forEach(([k, v]) => {
        if (v && v !== 'all') params[k] = v;
      });

      const res = await superAdminApi.getTrendsOverview(params);
      setData(res?.data || res);
    } catch (err) {
      console.error('Error loading disease trends:', err);
      setError(err.response?.data?.message || 'Unable to load disease trend data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTrends(filters, false);
  }, [filters, loadTrends]);

  const handleFilterChange = (patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleRunAnalysis = async () => {
    try {
      setAnalyzing(true);
      setStatusMessage('');
      await superAdminApi.triggerTrendAnalysis(true);
      setStatusMessage('Trend check completed across all connected hospitals.');
      await loadTrends(filters, true);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to run trend analysis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUpdateAlertStatus = async (alertId, payload) => {
    await superAdminApi.updateTrendAlertStatus(alertId, payload);
    setStatusMessage('Alert status updated.');
    await loadTrends(filters, true);
  };

  const cards = data?.overviewCards || {};
  const alerts = (data?.alerts || []).filter((a) => a.isActive);
  const hasActiveFilter = Object.entries(filters).some(([k, v]) => (k === 'startDate' || k === 'endDate' ? Boolean(v) : v !== 'all'));

  return (
    <section className="trend-section" aria-label="Disease Trend Analysis and Early Warning">
      {/* Clean Section Header */}
      <div className="trend-header-bar">
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--slate-900)', margin: '0 0 0.2rem 0' }}>
            Disease Trend Analysis & Early Warning
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--slate-500)', margin: 0 }}>
            Cross-hospital monitoring of increasing diseases, affected locations, and early warning alerts
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {hasActiveFilter && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
              onClick={() => setFilters(DEFAULT_FILTERS)}
            >
              <RotateCcw size={14} /> Reset Filters
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
            onClick={() => loadTrends(filters, true)}
            disabled={refreshing}
          >
            <RefreshCw size={14} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '0.45rem 0.95rem', fontSize: '0.8rem' }}
            onClick={handleRunAnalysis}
            disabled={analyzing}
          >
            <Activity size={14} />
            <span>{analyzing ? 'Checking...' : 'Check Latest Data'}</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div style={{
          background: '#ecfdf5',
          border: '1px solid #a7f3d0',
          color: '#065f46',
          borderRadius: '8px',
          padding: '0.65rem 0.95rem',
          fontSize: '0.84rem',
          fontWeight: 600
        }}>
          {statusMessage}
        </div>
      )}

      {error && (
        <div style={{
          background: '#fef2f2',
          border: '1px solid #fecaca',
          color: '#991b1b',
          borderRadius: '8px',
          padding: '0.75rem 1rem',
          fontSize: '0.84rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem'
        }}>
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '0.3rem 0.75rem', fontSize: '0.78rem' }}
            onClick={() => loadTrends(filters, true)}
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <LoadingState message="Loading cross-hospital disease trends..." />
      ) : !data && error ? (
        <EmptyState
          icon={ShieldAlert}
          title="Unable to Load Disease Trends"
          description="Please verify your backend server is running and try refreshing."
        />
      ) : (
        <>
          {/* A. Overview (4 simple cards) */}
          <div className="trend-grid-4">
            <StatCard
              title="Total reported cases"
              value={cards.totalCasesAcrossNetwork ?? 0}
              icon={Activity}
              color="primary"
              subtitle={`${cards.uniquePatients ?? 0} unique patients`}
            />
            <StatCard
              title="Connected hospitals"
              value={cards.connectedHospitalsTotal ?? 0}
              icon={Building2}
              color="secondary"
              subtitle={`${cards.reportingHospitalsCount ?? 0} reporting in range`}
            />
            <StatCard
              title="Diseases showing an increase"
              value={cards.diseasesShowingUnusualIncreases ?? 0}
              icon={TrendingUp}
              color="warning"
              subtitle="Above historical baseline"
            />
            <StatCard
              title="Areas requiring attention"
              value={cards.communitiesShowingAbnormalPatterns ?? 0}
              icon={MapPin}
              color="danger"
              subtitle={`${alerts.length} active early warning(s)`}
            />
          </div>

          {/* B. Disease Trends */}
          <DiseaseTrendChart
            diseaseAnalysis={data?.diseaseAnalysis}
            diseaseOptions={data?.filterOptions?.diseases || []}
            selectedDisease={filters.disease}
            startDate={filters.startDate}
            endDate={filters.endDate}
            onFilterChange={handleFilterChange}
          />

          {/* C. Early Warnings */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--slate-900)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <AlertTriangle size={18} color="#d97706" />
                <span>Early Warnings ({alerts.length})</span>
              </h3>
              <span style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                Signals flagged for review across connected hospitals
              </span>
            </div>

            {alerts.length > 0 ? (
              <div className="warning-grid">
                {alerts.map((alert) => (
                  <EarlyWarningCard
                    key={alert._id || alert.alertCode}
                    alert={alert}
                    onInspect={setSelectedAlert}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={ShieldAlert}
                title="No Early Warnings Active"
                description="All diseases and communities are currently within expected historical levels."
              />
            )}
          </div>

          {/* D. Hospital & Community Trends */}
          <HospitalComparisonChart
            hospitalAnalysis={data?.hospitalAnalysis}
            communityAnalysis={data?.communityAnalysis}
            filterOptions={data?.filterOptions || {}}
            filters={filters}
            onFilterChange={handleFilterChange}
          />
        </>
      )}

      <AlertDetails
        alert={selectedAlert}
        isOpen={Boolean(selectedAlert)}
        onClose={() => setSelectedAlert(null)}
        onUpdateStatus={handleUpdateAlertStatus}
      />
    </section>
  );
};

export default DiseaseTrendSection;

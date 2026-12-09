import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import superAdminApi from '../../api/superAdminApi';
import StatCard from '../../components/StatCard';
import Badge from '../../components/Badge';
import LoadingState from '../../components/LoadingState';
import DiseaseTrendSection from '../../components/trends/DiseaseTrendSection';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import {
  Users,
  Building2,
  Stethoscope,
  ShieldAlert,
  ArrowRight
} from 'lucide-react';

const COLORS = ['#0284c7', '#0d9488', '#f59e0b', '#ef4444', '#6366f1', '#8b5cf6', '#10b981', '#ec4899'];

const SuperAdminDashboard = () => {
  const [metrics, setMetrics] = useState({});
  const [charts, setCharts] = useState({});
  const [policies, setPolicies] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const res = await superAdminApi.getAnalytics();
      const payload = res?.data || res;
      if (payload) {
        setMetrics(payload.metrics || {});
        setCharts(payload.charts || {});
      }

      const policyRes = await superAdminApi.getPolicies();
      if (policyRes?.data) {
        setPolicies(policyRes.data.slice(0, 4));
      }
    } catch (err) {
      console.error('Error fetching superadmin metrics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  if (loading) {
    return <LoadingState message="Loading Statewide Healthcare Analytics & Surveillance Data..." />;
  }

  const diseaseData = charts.diseases
    ? Object.entries(charts.diseases)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
    : [];

  const districtData = charts.districts
    ? Object.entries(charts.districts)
        .map(([district, patients]) => ({ district, patients }))
        .sort((a, b) => b.patients - a.patients)
    : [];

  return (
    <div className="page-body animate-fade">
      {/* State Authority Header */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #0369a1 100%)',
          borderRadius: 'var(--radius-lg)',
          padding: 'clamp(1.35rem, 3vw, 2rem)',
          color: '#ffffff',
          marginBottom: '1.5rem',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem'
        }}
      >
        <div style={{ maxWidth: '720px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.3rem 0.8rem',
              borderRadius: '9999px',
              background: 'rgba(255, 255, 255, 0.14)',
              color: '#38bdf8',
              fontSize: '0.74rem',
              fontWeight: 700,
              letterSpacing: '0.03em',
              marginBottom: '0.65rem'
            }}
          >
            Directorate of Health & Family Welfare • State Health Authority
          </div>
          <h1 style={{ fontSize: 'clamp(1.35rem, 2.8vw, 1.8rem)', fontWeight: 800, color: '#ffffff', margin: '0 0 0.35rem 0', lineHeight: 1.25 }}>
            State Health Surveillance Command Center
          </h1>
          <p style={{ color: 'rgba(255, 255, 255, 0.78)', fontSize: '0.9rem', margin: 0 }}>
            Real-time cross-district disease surveillance, connected hospital caseloads & policy governance.
          </p>
        </div>

        <Link
          to="/superadmin/policies"
          className="btn"
          style={{
            background: '#38bdf8',
            color: '#0f172a',
            fontWeight: 700,
            padding: '0.65rem 1.15rem',
            borderRadius: 'var(--radius-md)',
            boxShadow: '0 4px 12px rgba(56, 189, 248, 0.3)'
          }}
        >
          <ShieldAlert size={18} />
          <span>Enact Health Policy</span>
        </Link>
      </div>

      {/* Top Metrics Row */}
      <div className="stat-grid" style={{ marginBottom: '1.5rem' }}>
        <StatCard
          title="Statewide Patients"
          value={metrics.totalPatients || 0}
          icon={Users}
          color="primary"
          subtitle="Aadhaar-verified records"
        />
        <StatCard
          title="Connected Hospitals"
          value={metrics.totalHospitals || 0}
          icon={Building2}
          color="secondary"
          subtitle="District healthcare hubs"
        />
        <StatCard
          title="Practicing Specialists"
          value={metrics.totalDoctors || 0}
          icon={Stethoscope}
          color="accent"
          subtitle="Registered doctors"
        />
        <StatCard
          title="Active State Policies"
          value={metrics.activePolicies || 0}
          icon={ShieldAlert}
          color="warning"
          subtitle="Public health directives"
        />
      </div>

      {/* Statewide Surveillance Charts Row */}
      <div className="trend-grid-2" style={{ marginBottom: '1.5rem' }}>
        {/* Disease Distribution Bar Chart */}
        <div className="card-modern" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--slate-900)', margin: '0 0 0.2rem 0' }}>
                Statewide Disease & Symptom Surveillance
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--slate-500)', margin: 0 }}>
                Real-time condition distribution across connected intake streams
              </p>
            </div>
            <span className="badge badge-danger" style={{ flexShrink: 0 }}>
              Live Data
            </span>
          </div>

          <div style={{ height: '275px', width: '100%' }}>
            {diseaseData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={diseaseData.slice(0, 8)} margin={{ top: 8, right: 10, left: -12, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={46}
                  />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', color: '#fff', borderRadius: '8px', border: 'none', fontSize: '12px' }}
                  />
                  <Bar dataKey="count" name="Cases" radius={[6, 6, 0, 0]} maxBarSize={42}>
                    {diseaseData.slice(0, 8).map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--slate-400)', fontSize: '0.85rem' }}>
                No symptom triage records found.
              </div>
            )}
          </div>
        </div>

        {/* District Caseload Distribution Chart */}
        <div className="card-modern" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--slate-900)', margin: '0 0 0.2rem 0' }}>
                District-Wise Patient Caseload
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--slate-500)', margin: 0 }}>
                Geographical concentration of medical consultations
              </p>
            </div>
            <span className="badge badge-primary" style={{ flexShrink: 0 }}>
              District Radar
            </span>
          </div>

          <div style={{ height: '275px', width: '100%' }}>
            {districtData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={districtData.slice(0, 8)} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" stroke="#64748b" fontSize={11} tickLine={false} allowDecimals={false} />
                  <YAxis dataKey="district" type="category" stroke="#64748b" fontSize={11} tickLine={false} width={95} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', color: '#fff', borderRadius: '8px', border: 'none', fontSize: '12px' }}
                  />
                  <Bar dataKey="patients" name="Patients" fill="#0d9488" radius={[0, 6, 6, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--slate-400)', fontSize: '0.85rem' }}>
                No district patient records logged.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Centralized Cross-Hospital Disease Trend Analysis & Early Warning Section */}
      <DiseaseTrendSection />

      {/* Active Policies Section */}
      <div className="card-modern" style={{ padding: '1.35rem', marginTop: '1.5rem' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            paddingBottom: '0.85rem',
            marginBottom: '1rem',
            borderBottom: '1px solid var(--slate-200)'
          }}
        >
          <div>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--slate-900)', margin: '0 0 0.15rem 0' }}>
              Active State Health Directives
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--slate-500)', margin: 0 }}>
              Statewide public health protocols broadcasted to all hospitals
            </p>
          </div>
          <Link
            to="/superadmin/policies"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.84rem',
              fontWeight: 700,
              color: 'var(--primary)'
            }}
          >
            <span>Manage All Policies</span>
            <ArrowRight size={15} />
          </Link>
        </div>

        <div className="trend-grid-2">
          {policies.length > 0 ? (
            policies.map((p) => (
              <div
                key={p._id}
                style={{
                  border: '1px solid var(--slate-200)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1rem',
                  background: 'var(--slate-50)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '0.5rem'
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <Badge variant={p.category}>{p.category}</Badge>
                    <Badge variant={p.status}>{p.status}</Badge>
                  </div>
                  <h4 style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--slate-900)', margin: '0 0 0.3rem 0' }}>
                    {p.title}
                  </h4>
                  <p style={{ fontSize: '0.82rem', color: 'var(--slate-600)', margin: 0 }}>
                    {p.description}
                  </p>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)', paddingTop: '0.35rem' }}>
                  Effective: {new Date(p.effectiveDate || p.createdAt).toLocaleDateString()}
                </div>
              </div>
            ))
          ) : (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '1.75rem', color: 'var(--slate-500)', fontSize: '0.85rem' }}>
              No health policies active. Click &ldquo;Enact Health Policy&rdquo; to create one.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SuperAdminDashboard;

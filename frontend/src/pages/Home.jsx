import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import authApi from '../api/authApi';
import {
  Building2,
  Stethoscope,
  ShieldCheck,
  UserCheck,
  Activity,
  ArrowRight,
  TrendingUp,
  HeartHandshake,
  Sparkles
} from 'lucide-react';

const Home = () => {
  const [stats, setStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    const fetchLiveStats = async () => {
      try {
        const res = await authApi.getPublicStats();
        if (res?.data) {
          setStats(res.data);
        }
      } catch (err) {
        console.error('Error fetching live system stats:', err);
      } finally {
        setLoadingStats(false);
      }
    };
    fetchLiveStats();
  }, []);
  return (
    <div className="animate-fade">
      {/* Hero Section */}
      <section style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #0284c7 100%)',
        color: '#fff',
        padding: 'clamp(2.5rem, 6vw, 5rem) clamp(1.25rem, 4vw, 3rem)',
        borderRadius: 'var(--radius-xl)',
        marginBottom: '2.5rem',
        position: 'relative',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-xl)'
      }}>
        <div style={{
          position: 'absolute',
          top: '-20%',
          right: '-10%',
          width: '450px',
          height: '450px',
          background: 'radial-gradient(circle, rgba(2, 132, 199, 0.25) 0%, transparent 70%)',
          borderRadius: '50%',
          pointerEvents: 'none'
        }} />

        <div style={{ maxWidth: '900px', margin: '0 auto', textAlign: 'center', position: 'relative', zIndex: 2 }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.4rem 0.9rem',
            borderRadius: '9999px',
            background: 'rgba(255, 255, 255, 0.12)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            fontSize: 'clamp(0.75rem, 2vw, 0.85rem)',
            fontWeight: 600,
            marginBottom: '1.25rem',
            color: 'var(--primary-light)',
            maxWidth: '100%',
            textAlign: 'center'
          }}>
            <Sparkles size={15} style={{ flexShrink: 0 }} />
            <span>National Health Mission &bull; Integrated State Healthcare</span>
          </div>

          <h1 style={{
            fontSize: 'clamp(1.85rem, 5.5vw, 3.25rem)',
            fontWeight: 800,
            lineHeight: 1.2,
            letterSpacing: '-0.03em',
            marginBottom: '1.25rem'
          }}>
            Digital Unified Healthcare Operations & <span style={{ color: '#38bdf8' }}>State-Wide Symptom Surveillance</span>
          </h1>

          <p style={{
            fontSize: 'clamp(0.95rem, 2.5vw, 1.15rem)',
            color: 'var(--slate-300)',
            lineHeight: 1.6,
            marginBottom: '2rem',
            maxWidth: '750px',
            margin: '0 auto 2rem auto'
          }}>
            Connecting Hospital Administrators, Certified Medical Specialists, Citizens, and State Health Authorities under a secure Aadhaar-verified unified digital ecosystem.
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
            <Link to="/patient-signup" className="btn btn-primary" style={{ padding: '0.85rem 1.75rem', fontSize: 'clamp(0.9rem, 2vw, 1rem)', borderRadius: '12px' }}>
              <span>Citizen Registration</span>
              <ArrowRight size={18} />
            </Link>
            <Link to="/login-admin" className="btn" style={{
              padding: '0.85rem 1.75rem',
              fontSize: 'clamp(0.9rem, 2vw, 1rem)',
              borderRadius: '12px',
              background: 'rgba(255, 255, 255, 0.12)',
              color: '#fff',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(255, 255, 255, 0.25)'
            }}>
              <Building2 size={18} />
              <span>Hospital Staff Portal</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Live System Metrics Section */}
      <div style={{ marginBottom: '3.5rem' }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
          padding: '0 0.5rem',
          flexWrap: 'wrap',
          gap: '0.5rem'
        }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--slate-500)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            National Health Grid Live Metrics
          </div>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.75rem',
            fontWeight: 700,
            color: '#15803d',
            background: '#dcfce7',
            border: '1px solid #bbf7d0',
            padding: '0.3rem 0.75rem',
            borderRadius: '20px'
          }}>
            <span style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: '#16a34a',
              boxShadow: '0 0 0 2px rgba(22, 163, 74, 0.25)'
            }} />
            <span>Database Live Synced</span>
          </div>
        </div>

        <div className="stat-grid">
          {/* Card 1: Verified Patients */}
          <div className="stat-card">
            <div>
              <div className="stat-label">Verified Patient Profiles</div>
              <div className="stat-value">
                {loadingStats ? '...' : (stats?.totalPatients !== undefined ? stats.totalPatients : 0)}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--success)', fontWeight: 600, marginTop: '0.2rem' }}>
                &uarr; 12-Digit Aadhaar Unique
              </div>
            </div>
            <div className="stat-icon-wrapper" style={{ background: 'var(--primary-light)', color: 'var(--primary)' }}>
              <UserCheck size={26} />
            </div>
          </div>

          {/* Card 2: Network Hospitals */}
          <div className="stat-card">
            <div>
              <div className="stat-label">Network Hospitals</div>
              <div className="stat-value">
                {loadingStats ? '...' : (stats?.totalHospitals !== undefined ? stats.totalHospitals : 0)}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--primary)', fontWeight: 600, marginTop: '0.2rem' }}>
                {stats?.totalDistricts ? `${stats.totalDistricts} Districts Connected` : 'Districts Connected'}
              </div>
            </div>
            <div className="stat-icon-wrapper" style={{ background: 'var(--secondary-light)', color: 'var(--secondary)' }}>
              <Building2 size={26} />
            </div>
          </div>

          {/* Card 3: Practicing Doctors */}
          <div className="stat-card">
            <div>
              <div className="stat-label">Practicing Doctors</div>
              <div className="stat-value">
                {loadingStats ? '...' : (stats?.totalDoctors !== undefined ? stats.totalDoctors : 0)}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--accent)', fontWeight: 600, marginTop: '0.2rem' }}>
                Verified Credentials
              </div>
            </div>
            <div className="stat-icon-wrapper" style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}>
              <Stethoscope size={26} />
            </div>
          </div>

          {/* Card 4: Symptom Surge Surveillance */}
          <div className="stat-card">
            <div>
              <div className="stat-label">Symptom Surge Early Detection</div>
              <div className="stat-value">
                {stats?.surveillanceStatus || '24/7 Live'}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--warning)', fontWeight: 600, marginTop: '0.2rem' }}>
                {stats?.totalStates ? `${stats.totalStates} States Active Surveillance` : 'Cross-State Analytics'}
              </div>
            </div>
            <div className="stat-icon-wrapper" style={{ background: 'var(--warning-light)', color: 'var(--warning)' }}>
              <TrendingUp size={26} />
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Portals Selection */}
      <section style={{ marginBottom: '4rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <h2 style={{ fontSize: 'clamp(1.6rem, 4vw, 2.25rem)', fontWeight: 800, color: 'var(--slate-900)', letterSpacing: '-0.02em' }}>
            Choose Your Dedicated Role Portal
          </h2>
          <p style={{ color: 'var(--slate-500)', fontSize: 'clamp(0.9rem, 2vw, 1.05rem)', marginTop: '0.4rem' }}>
            Tailored workspaces designed for fast clinical workflows, administration, and public health governance.
          </p>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))',
          gap: '1.5rem'
        }}>
          {/* Hospital Admin */}
          <div className="card-modern" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderTop: '4px solid var(--primary)' }}>
            <div>
              <div style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: 'var(--primary-light)',
                color: 'var(--primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1rem'
              }}>
                <Building2 size={24} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--slate-900)', marginBottom: '0.5rem' }}>
                Hospital Admin
              </h3>
              <p style={{ color: 'var(--slate-600)', fontSize: '0.88rem', lineHeight: 1.5, marginBottom: '1.5rem' }}>
                Verify 12-digit Aadhaar, onboard patients, manage medical practitioner schedule, and assign doctors to OPD cases.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <Link to="/login-admin" className="btn btn-primary" style={{ flex: 1 }}>
                Admin Sign In
              </Link>
              <Link to="/register-admin" className="btn btn-secondary" style={{ padding: '0.75rem 1rem' }}>
                Register
              </Link>
            </div>
          </div>

          {/* Doctor Portal */}
          <div className="card-modern" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderTop: '4px solid var(--secondary)' }}>
            <div>
              <div style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: 'var(--secondary-light)',
                color: 'var(--secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1rem'
              }}>
                <Stethoscope size={24} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--slate-900)', marginBottom: '0.5rem' }}>
                Doctor Workspace
              </h3>
              <p style={{ color: 'var(--slate-600)', fontSize: '0.88rem', lineHeight: 1.5, marginBottom: '1.5rem' }}>
                Review assigned OPD queues, inspect previous clinical history, issue structured digital prescriptions, and track recovery.
              </p>
            </div>
            <Link to="/login-doctor" className="btn btn-primary" style={{ background: 'linear-gradient(135deg, var(--secondary), var(--secondary-hover))', width: '100%' }}>
              Doctor Sign In
            </Link>
          </div>

          {/* Patient Portal */}
          <div className="card-modern" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderTop: '4px solid var(--accent)' }}>
            <div>
              <div style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: 'var(--accent-light)',
                color: 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1rem'
              }}>
                <HeartHandshake size={24} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--slate-900)', marginBottom: '0.5rem' }}>
                Patient Care Portal
              </h3>
              <p style={{ color: 'var(--slate-600)', fontSize: '0.88rem', lineHeight: 1.5, marginBottom: '1.5rem' }}>
                Access verified medical records, active doctor consultations, digital prescriptions with dosages, and appointment schedules.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <Link to="/login-patient" className="btn btn-primary" style={{ flex: 1, background: 'linear-gradient(135deg, var(--accent), #4f46e5)' }}>
                Patient Sign In
              </Link>
              <Link to="/patient-signup" className="btn btn-secondary" style={{ padding: '0.75rem 1rem' }}>
                Sign Up
              </Link>
            </div>
          </div>

          {/* State SuperAdmin */}
          <div className="card-modern" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderTop: '4px solid var(--slate-900)' }}>
            <div>
              <div style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: 'var(--slate-100)',
                color: 'var(--slate-900)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1rem'
              }}>
                <ShieldCheck size={24} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--slate-900)', marginBottom: '0.5rem' }}>
                State SuperAdmin
              </h3>
              <p style={{ color: 'var(--slate-600)', fontSize: '0.88rem', lineHeight: 1.5, marginBottom: '1.5rem' }}>
                State-level health intelligence, district-wise disease surge monitoring, health policy announcements, and statewide registry auditing.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <Link to="/superadmin-login" className="btn btn-primary" style={{ flex: 1, background: 'var(--slate-900)' }}>
                Authority Sign In
              </Link>
              <Link to="/superadmin-signup" className="btn btn-secondary" style={{ padding: '0.75rem 1rem' }}>
                Register
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Site Footer */}
      <footer
        style={{
          background: '#0f172a',
          color: '#cbd5e1',
          borderRadius: 'var(--radius-xl)',
          padding: 'clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2.5rem)',
          marginTop: '1rem',
          marginBottom: '1.5rem',
          border: '1px solid #1e293b'
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '2rem',
            paddingBottom: '1.75rem',
            borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
          }}
        >
          {/* Brand Summary */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.75rem' }}>
              <div className="navbar-logo-icon">
                <Activity size={19} />
              </div>
              <span style={{ fontWeight: 800, fontSize: '1.15rem', color: '#ffffff' }}>
                Swasthya<span style={{ color: '#38bdf8' }}>Sankalp</span>
              </span>
            </div>
            <p style={{ fontSize: '0.84rem', lineHeight: 1.6, color: '#94a3b8', margin: 0 }}>
              Centralized healthcare network connecting hospitals, doctors, citizens, and public health authorities for unified clinical care and early disease trend monitoring.
            </p>
          </div>

          {/* Access Portals */}
          <div>
            <h4 style={{ fontSize: '0.82rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#ffffff', marginBottom: '0.85rem' }}>
              Access Portals
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.86rem' }}>
              <Link to="/login-patient" style={{ color: '#cbd5e1' }}>Citizen / Patient Portal</Link>
              <Link to="/login-admin" style={{ color: '#cbd5e1' }}>Hospital Admin Portal</Link>
              <Link to="/login-doctor" style={{ color: '#cbd5e1' }}>Doctor Workspace</Link>
              <Link to="/superadmin-login" style={{ color: '#cbd5e1' }}>State SuperAdmin Authority</Link>
            </div>
          </div>

          {/* Onboarding */}
          <div>
            <h4 style={{ fontSize: '0.82rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#ffffff', marginBottom: '0.85rem' }}>
              Onboarding
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.86rem' }}>
              <Link to="/patient-signup" style={{ color: '#cbd5e1' }}>Citizen Health Registration</Link>
              <Link to="/register-admin" style={{ color: '#cbd5e1' }}>Register Hospital Facility</Link>
              <Link to="/superadmin-signup" style={{ color: '#cbd5e1' }}>State Authority Registration</Link>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            paddingTop: '1.25rem',
            fontSize: '0.8rem',
            color: '#94a3b8'
          }}
        >
          <span>&copy; {new Date().getFullYear()} SwasthyaSankalp &bull; Centralized Healthcare Management System</span>
          <span>Aadhaar-Indexed Unified Health Network</span>
        </div>
      </footer>
    </div>
  );
};

export default Home;

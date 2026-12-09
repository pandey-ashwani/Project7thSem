import React from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Reusable Loading State Component
 */
const LoadingState = ({ message = 'Loading records...' }) => {
  return (
    <div
      className="card-modern"
      style={{
        padding: '2.5rem 1.5rem',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.85rem'
      }}
    >
      <Loader2
        size={34}
        color="var(--primary)"
        style={{ animation: 'spin 0.9s linear infinite' }}
      />
      <p style={{ color: 'var(--slate-500)', fontWeight: 500, fontSize: '0.88rem', margin: 0 }}>
        {message}
      </p>
    </div>
  );
};

export default LoadingState;

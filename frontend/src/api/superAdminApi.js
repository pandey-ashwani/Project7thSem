import api from './client';

export const superAdminApi = {
  getAnalytics: async () => {
    const res = await api.get('/superadmin/analytics');
    return res.data;
  },

  getPatients: async (params = {}) => {
    const res = await api.get('/superadmin/patients', { params });
    return res.data;
  },

  getDoctors: async () => {
    const res = await api.get('/superadmin/doctors');
    return res.data;
  },

  getHospitals: async () => {
    const res = await api.get('/superadmin/hospitals');
    return res.data;
  },

  getPolicies: async () => {
    const res = await api.get('/superadmin/policies');
    return res.data;
  },

  createPolicy: async (data) => {
    const res = await api.post('/superadmin/policies', data);
    return res.data;
  },

  updatePolicy: async (id, data) => {
    const res = await api.put(`/superadmin/policies/${id}`, data);
    return res.data;
  },

  deletePolicy: async (id) => {
    const res = await api.delete(`/superadmin/policies/${id}`);
    return res.data;
  },

  getProfile: async () => {
    const res = await api.get('/superadmin/profile');
    return res.data;
  },

  // Centralized Disease Trend Detection & Early Warning APIs
  getTrendsOverview: async (params = {}) => {
    const res = await api.get('/superadmin/trends/overview', { params });
    return res.data;
  },

  getDiseaseTrends: async (params = {}) => {
    const res = await api.get('/superadmin/trends/diseases', { params });
    return res.data;
  },

  getSymptomTrends: async (params = {}) => {
    const res = await api.get('/superadmin/trends/symptoms', { params });
    return res.data;
  },

  getHospitalComparisons: async (params = {}) => {
    const res = await api.get('/superadmin/trends/hospitals', { params });
    return res.data;
  },

  getCommunityTrends: async (params = {}) => {
    const res = await api.get('/superadmin/trends/communities', { params });
    return res.data;
  },

  getGeographicalTrends: async (params = {}) => {
    const res = await api.get('/superadmin/trends/geographical', { params });
    return res.data;
  },

  getTrendForecast: async (params = {}) => {
    const res = await api.get('/superadmin/trends/forecast', { params });
    return res.data;
  },

  getTrendAlerts: async (params = {}) => {
    const res = await api.get('/superadmin/trends/alerts', { params });
    return res.data;
  },

  getTrendAlertById: async (id) => {
    const res = await api.get(`/superadmin/trends/alerts/${id}`);
    return res.data;
  },

  updateTrendAlertStatus: async (id, payload) => {
    const res = await api.patch(`/superadmin/trends/alerts/${id}/status`, payload);
    return res.data;
  },

  triggerTrendAnalysis: async (force = true) => {
    const res = await api.post('/superadmin/trends/analyze', { force });
    return res.data;
  }
};

export default superAdminApi;

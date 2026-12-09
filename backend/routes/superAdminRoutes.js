const express = require('express');
const router = express.Router();
const superAdminController = require('../controllers/superAdminController');
const trendController = require('../controllers/trendController');
const { authenticate } = require('../middleware/authMiddleware');
const { requireSuperAdmin } = require('../middleware/roleMiddleware');
const { validatePolicy } = require('../validators/superAdminValidator');

// Apply authentication and SuperAdmin role enforcement
router.use(authenticate);
router.use(requireSuperAdmin);

// Analytics & Public Health Surveillance Metrics
router.get('/analytics', (req, res, next) => superAdminController.getAnalytics(req, res, next));
router.get('/dashboard', (req, res, next) => superAdminController.getAnalytics(req, res, next));
router.get('/metrics', (req, res, next) => superAdminController.getAnalytics(req, res, next));

// Statewide Data
router.get('/patients', (req, res, next) => superAdminController.getPatients(req, res, next));
router.get('/doctors', (req, res, next) => superAdminController.getDoctors(req, res, next));
router.get('/hospitals', (req, res, next) => superAdminController.getHospitals(req, res, next));

// Health Policies Governance CRUD
router.get('/policies', (req, res, next) => superAdminController.getPolicies(req, res, next));
router.post('/policies', validatePolicy, (req, res, next) => superAdminController.createPolicy(req, res, next));
router.put('/policies/:id', validatePolicy, (req, res, next) => superAdminController.updatePolicy(req, res, next));
router.delete('/policies/:id', (req, res, next) => superAdminController.deletePolicy(req, res, next));

// Centralized Cross-Hospital Disease Trend Detection & Early Warning
router.get('/trends/overview', (req, res, next) => trendController.getOverview(req, res, next));
router.get('/trends/diseases', (req, res, next) => trendController.getDiseases(req, res, next));
router.get('/trends/symptoms', (req, res, next) => trendController.getSymptoms(req, res, next));
router.get('/trends/hospitals', (req, res, next) => trendController.getHospitals(req, res, next));
router.get('/trends/communities', (req, res, next) => trendController.getCommunities(req, res, next));
router.get('/trends/geographical', (req, res, next) => trendController.getGeographical(req, res, next));
router.get('/trends/forecast', (req, res, next) => trendController.getForecast(req, res, next));
router.get('/trends/alerts', (req, res, next) => trendController.getAlerts(req, res, next));
router.get('/trends/alerts/:id', (req, res, next) => trendController.getAlertById(req, res, next));
router.patch('/trends/alerts/:id/status', (req, res, next) => trendController.updateAlertStatus(req, res, next));
router.put('/trends/alerts/:id/status', (req, res, next) => trendController.updateAlertStatus(req, res, next));
router.post('/trends/analyze', (req, res, next) => trendController.triggerAnalysis(req, res, next));

// SuperAdmin Profile
router.get('/profile', (req, res, next) => superAdminController.getProfile(req, res, next));

module.exports = router;

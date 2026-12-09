const centralAggregationService = require('../services/centralAggregationService');
const diseaseTrendService = require('../services/diseaseTrendService');
const symptomTrendService = require('../services/symptomTrendService');
const crossHospitalAnalysisService = require('../services/crossHospitalAnalysisService');
const communityDetectionService = require('../services/communityDetectionService');
const earlyWarningService = require('../services/earlyWarningService');
const forecastingService = require('../services/forecastingService');
const scheduledAnalysisJob = require('../services/scheduledAnalysisJob');
const { successResponse } = require('../utils/response');
const { NotFoundError, BadRequestError } = require('../utils/errors');

const extractFilters = (query = {}) => ({
  level: query.level || 'all',
  country: query.country || 'all',
  state: query.state || 'all',
  district: query.district || 'all',
  hospital: query.hospital || 'all',
  village: query.village || 'all',
  disease: query.disease || 'all',
  symptom: query.symptom || 'all',
  startDate: query.startDate || null,
  endDate: query.endDate || null,
  search: query.search || '',
  lookbackDays: query.lookbackDays ? Number(query.lookbackDays) : 60,
  granularity: query.granularity || 'daily'
});

class TrendController {
  /**
   * GET /api/superadmin/trends/overview
   * Unified overview payload for the Super Admin Dashboard's Disease Trend Analysis & Early Warning section
   */
  async getOverview(req, res, next) {
    try {
      const filters = extractFilters(req.query);
      const aggregation = await centralAggregationService.aggregateEncounters(filters);
      const diseaseAnalysis = diseaseTrendService.analyzeDiseases(aggregation, filters);
      const symptomAnalysis = symptomTrendService.analyzeSymptoms(aggregation, filters);
      const hospitalAnalysis = crossHospitalAnalysisService.analyzeHospitals(aggregation, filters);
      const communityAnalysis = communityDetectionService.analyzeCommunities(aggregation, filters);
      const forecast = forecastingService.generateForecast(diseaseAnalysis, filters);

      // Fetch persisted alerts, or evaluate live if none persisted yet
      let persistedAlerts = await earlyWarningService.getAlerts({
        state: filters.state,
        district: filters.district,
        limit: 50
      });
      const jobStatus = await scheduledAnalysisJob.getStatus();

      if (!jobStatus.lastSuccessfulAt && persistedAlerts.length === 0) {
        const candidates = earlyWarningService.evaluateCandidateSignals({
          diseaseAnalysis,
          symptomAnalysis,
          crossHospitalAnalysis: hospitalAnalysis,
          communityAnalysis,
          dataQuality: aggregation.dataQuality
        });
        if (candidates.length > 0) {
          await earlyWarningService.syncAlertsToDatabase(candidates);
          persistedAlerts = await earlyWarningService.getAlerts({
            state: filters.state,
            district: filters.district,
            limit: 50
          });
        }
      }

      const activeAlerts = persistedAlerts.filter((a) => a.isActive);
      const newCasesInPeriod = diseaseAnalysis.diseases.reduce((s, d) => s + d.weeklyCases, 0);

      return successResponse(res, 'Centralized cross-hospital disease trend overview loaded', {
        overviewCards: {
          totalCasesAcrossNetwork: aggregation.summaryCounts.totalVisits,
          uniquePatients: aggregation.summaryCounts.uniquePatients,
          confirmedEpisodes: aggregation.summaryCounts.confirmedEpisodes,
          newCasesInSelectedPeriod: newCasesInPeriod,
          connectedHospitalsTotal: aggregation.summaryCounts.connectedHospitalsTotal,
          reportingHospitalsCount: aggregation.summaryCounts.reportingHospitals,
          diseasesShowingUnusualIncreases: diseaseAnalysis.anomalousDiseasesCount,
          communitiesShowingAbnormalPatterns: communityAnalysis.abnormalCommunitiesCount,
          activeEarlyWarningSignals: activeAlerts.length
        },
        filterOptions: aggregation.filterOptions,
        dataQuality: aggregation.dataQuality,
        diseaseAnalysis,
        symptomAnalysis,
        hospitalAnalysis,
        communityAnalysis,
        forecast,
        alerts: persistedAlerts,
        jobStatus
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/superadmin/trends/diseases
   */
  async getDiseases(req, res, next) {
    try {
      const filters = extractFilters(req.query);
      const aggregation = await centralAggregationService.aggregateEncounters(filters);
      const diseaseAnalysis = diseaseTrendService.analyzeDiseases(aggregation, filters);
      return successResponse(res, 'Disease trend analysis loaded', {
        summaryCounts: aggregation.summaryCounts,
        dataQuality: aggregation.dataQuality,
        ...diseaseAnalysis
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/superadmin/trends/symptoms
   */
  async getSymptoms(req, res, next) {
    try {
      const filters = extractFilters(req.query);
      const aggregation = await centralAggregationService.aggregateEncounters(filters);
      const symptomAnalysis = symptomTrendService.analyzeSymptoms(aggregation, filters);
      return successResponse(res, 'Syndromic surveillance trends loaded', {
        summaryCounts: aggregation.summaryCounts,
        dataQuality: aggregation.dataQuality,
        ...symptomAnalysis
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/superadmin/trends/hospitals
   */
  async getHospitals(req, res, next) {
    try {
      const filters = extractFilters(req.query);
      const aggregation = await centralAggregationService.aggregateEncounters(filters);
      const hospitalAnalysis = crossHospitalAnalysisService.analyzeHospitals(aggregation, filters);
      return successResponse(res, 'Cross-hospital comparison loaded', {
        summaryCounts: aggregation.summaryCounts,
        dataQuality: aggregation.dataQuality,
        ...hospitalAnalysis
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/superadmin/trends/communities
   */
  async getCommunities(req, res, next) {
    try {
      const filters = extractFilters(req.query);
      const aggregation = await centralAggregationService.aggregateEncounters(filters);
      const communityAnalysis = communityDetectionService.analyzeCommunities(aggregation, filters);
      return successResponse(res, 'Community-level pattern analysis loaded', {
        summaryCounts: aggregation.summaryCounts,
        dataQuality: aggregation.dataQuality,
        ...communityAnalysis
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/superadmin/trends/geographical
   */
  async getGeographical(req, res, next) {
    try {
      const filters = extractFilters(req.query);
      const aggregation = await centralAggregationService.aggregateEncounters(filters);
      const communityAnalysis = communityDetectionService.analyzeCommunities(aggregation, filters);
      const alerts = await earlyWarningService.getAlerts({
        activeOnly: true,
        state: filters.state,
        district: filters.district
      });

      const regionsWithAlerts = communityAnalysis.geographicalRegions.map((reg) => ({
        ...reg,
        relatedAlerts: alerts.filter(
          (a) =>
            (a.affectedRegion?.district || '').toLowerCase().includes(reg.district.toLowerCase()) ||
            (a.affectedRegion?.state || '').toLowerCase() === reg.state.toLowerCase()
        )
      }));

      return successResponse(res, 'Geographical trend distribution loaded', {
        regions: regionsWithAlerts,
        clusters: communityAnalysis.geographicalClusters,
        dataQuality: aggregation.dataQuality
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/superadmin/trends/forecast
   */
  async getForecast(req, res, next) {
    try {
      const filters = extractFilters(req.query);
      const aggregation = await centralAggregationService.aggregateEncounters(filters);
      const diseaseAnalysis = diseaseTrendService.analyzeDiseases(aggregation, filters);
      const forecast = forecastingService.generateForecast(diseaseAnalysis, filters);
      return successResponse(res, 'Disease trend forecast computed', forecast);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/superadmin/trends/alerts
   */
  async getAlerts(req, res, next) {
    try {
      const alerts = await earlyWarningService.getAlerts(req.query);
      const jobStatus = await scheduledAnalysisJob.getStatus();
      return successResponse(res, 'Early warning alerts loaded', {
        alerts,
        jobStatus
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/superadmin/trends/alerts/:id
   */
  async getAlertById(req, res, next) {
    try {
      const alert = await earlyWarningService.getAlertById(req.params.id);
      if (!alert) {
        throw new NotFoundError('Early warning alert not found.');
      }
      return successResponse(res, 'Early warning alert details loaded', alert);
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH/PUT /api/superadmin/trends/alerts/:id/status
   */
  async updateAlertStatus(req, res, next) {
    try {
      const { classificationStage, reviewNotes } = req.body;
      if (!classificationStage) {
        throw new BadRequestError('classificationStage is required.');
      }
      const updated = await earlyWarningService.updateAlertStatus(req.params.id, {
        classificationStage,
        reviewNotes,
        reviewedBy: req.user._id
      });
      if (!updated) {
        throw new NotFoundError('Early warning alert not found.');
      }
      return successResponse(res, 'Alert verification status updated', updated);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/superadmin/trends/analyze
   * Authorized manual trigger for centralized cross-hospital analysis
   */
  async triggerAnalysis(req, res, next) {
    try {
      const force = req.body?.force !== false;
      const result = await scheduledAnalysisJob.runAnalysis({
        triggerType: 'manual',
        triggeredBy: req.user._id,
        force
      });
      const jobStatus = await scheduledAnalysisJob.getStatus();
      return successResponse(res, 'Centralized cross-hospital analysis executed', {
        runResult: result,
        jobStatus
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new TrendController();

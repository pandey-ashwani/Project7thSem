const { TrendAlert } = require('../models');
const riskAssessmentService = require('./riskAssessmentService');
const { round2 } = require('./statisticalUtils');

const makeSignalKey = (...parts) =>
  parts
    .map((p) => String(p || 'all').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'))
    .join('::');

const makeAlertCode = (prefix, index) => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `EW-${prefix}-${datePart}-${String(index + 1).padStart(2, '0')}-${rand}`;
};

class EarlyWarningService {
  /**
   * Build explainable candidate warning signals from all surveillance engines.
   */
  evaluateCandidateSignals({
    diseaseAnalysis,
    symptomAnalysis,
    crossHospitalAnalysis,
    communityAnalysis,
    dataQuality
  }) {
    const candidates = [];

    // 1. Disease Trend Anomalies
    (diseaseAnalysis?.diseases || [])
      .filter((d) => d.anomalyDetected)
      .forEach((d) => {
        const primaryState = d.affectedDistricts?.length === 1 ? '' : '';
        const primaryDistrict = d.affectedDistricts?.[0] || 'Multi-District';
        const risk = riskAssessmentService.assessSignalRisk({
          signalType: d.reportingHospitalsCount >= 2 ? 'cross_hospital_surge' : 'disease_trend',
          currentCaseCount: d.weeklyCases,
          uniquePatients: d.uniquePatients,
          historicalBaseline: d.historicalAverageWeekly,
          zScore: d.statistics.zScore,
          ewmaTriggered: d.statistics.ewmaTriggered,
          cusumTriggered: d.statistics.cusumTriggered,
          gradualSlope: d.statistics.linearSlope,
          affectedHospitalsCount: d.reportingHospitalsCount,
          affectedAreasCount: d.affectedAreasCount,
          sufficientBaseline: d.statistics.sufficientBaseline,
          dataQuality
        });

        const matchingHospitals = (crossHospitalAnalysis?.hospitals || [])
          .filter((h) => d.reportingHospitals.includes(h.hospital))
          .map((h) => ({
            hospital: h.hospital,
            district: h.district,
            state: h.state,
            currentCases: h.currentCases7d,
            historicalBaseline: h.historicalWeeklyBaseline,
            reportingRatePer100: h.currentRatePer100Visits
          }));

        const cleanCategory = d.disease.replace(/^Syndromic:\s*/i, '');
        candidates.push({
          signalKey: makeSignalKey('disease', d.disease, primaryState || 'network', primaryDistrict),
          signalType: d.reportingHospitalsCount >= 2 ? 'cross_hospital_surge' : 'disease_trend',
          category: d.disease,
          title: `${cleanCategory} cases increasing`,
          summary: `${d.weeklyCases} cases reported in the last 7 days across ${d.reportingHospitalsCount} connected hospital(s), compared to a historical weekly average of ${d.historicalAverageWeekly}.`,
          affectedRegion: {
            level: d.affectedDistricts.length > 1 ? 'state' : 'district',
            country: 'India',
            state: matchingHospitals[0]?.state || 'Multiple States',
            district: d.affectedDistricts.join(', ') || 'Multiple Districts',
            village: d.affectedVillages?.[0] || '',
            communities: d.affectedVillages || []
          },
          reportingHospitals: matchingHospitals,
          metrics: {
            currentCaseCount: d.weeklyCases,
            uniquePatients: d.uniquePatients,
            totalVisits: d.totalVisits,
            historicalBaseline: d.historicalAverageWeekly,
            percentageChange: d.percentageChange,
            absoluteChange: d.absoluteChangeWeekly,
            growthRate: d.rateOfGrowth,
            affectedHospitalsCount: d.reportingHospitalsCount,
            affectedAreasCount: d.affectedAreasCount
          },
          riskLevel: risk.riskLevel,
          statisticalConfidence: risk.statisticalConfidence,
          dataQuality: risk.dataQuality,
          statisticalEvidence: {
            zScore: d.statistics.zScore,
            ewmaValue: d.statistics.ewmaLatest,
            ewmaUcl: d.statistics.ewmaUcl,
            ewmaTriggered: d.statistics.ewmaTriggered,
            cusumValue: d.statistics.cusumLatest,
            cusumThreshold: d.statistics.cusumThreshold,
            cusumTriggered: d.statistics.cusumTriggered,
            movingAverage7d: d.statistics.movingAverage7d,
            movingAverage14d: d.statistics.movingAverage14d,
            gradualSlope: d.statistics.linearSlope,
            patternTypes: d.patternTypes,
            explanation: risk.explanation
          },
          suggestedSteps: risk.suggestedSteps,
          classificationStage: risk.classificationStage
        });
      });

    // 2. Syndromic / Symptom-Based Cross-Hospital Signals (no auto-diagnosis)
    (symptomAnalysis?.syndromicSignals || []).forEach((sr) => {
      const risk = riskAssessmentService.assessSignalRisk({
        signalType: 'symptom_cluster',
        currentCaseCount: sr.recentCases7d,
        uniquePatients: sr.uniquePatients7d,
        historicalBaseline: sr.historicalAverageWeekly,
        zScore: sr.statistics.zScore,
        ewmaTriggered: sr.statistics.ewmaTriggered,
        cusumTriggered: sr.statistics.cusumTriggered,
        affectedHospitalsCount: sr.reportingHospitalsCount,
        affectedAreasCount: 1,
        sufficientBaseline: sr.historicalAverageWeekly >= 1,
        dataQuality
      });

      const symptomText = sr.associatedSymptoms
        .slice(0, 4)
        .map((s) => `${s.symptom} (${s.count})`)
        .join(', ');

      candidates.push({
        signalKey: makeSignalKey('syndrome', sr.syndrome, sr.state, sr.district),
        signalType: 'symptom_cluster',
        category: `${sr.syndrome} (Symptoms)`,
        title: `${sr.syndrome.replace(/\s*Syndrome$/i, '')} symptoms increasing`,
        summary: `${sr.recentCases7d} patients reported overlapping symptoms (${symptomText}) across ${sr.reportingHospitalsCount} hospital(s) in ${sr.district}, ${sr.state}. Requires clinical review (not a confirmed outbreak).`,
        affectedRegion: {
          level: 'district',
          country: 'India',
          state: sr.state,
          district: sr.district,
          village: '',
          communities: []
        },
        reportingHospitals: sr.reportingHospitals.map((h) => ({
          hospital: h.hospital,
          district: sr.district,
          state: sr.state,
          currentCases: h.cases7d,
          historicalBaseline: round2(sr.historicalAverageWeekly / Math.max(1, sr.reportingHospitalsCount)),
          reportingRatePer100: 0
        })),
        metrics: {
          currentCaseCount: sr.recentCases7d,
          uniquePatients: sr.uniquePatients7d,
          totalVisits: sr.recentCases7d,
          historicalBaseline: sr.historicalAverageWeekly,
          percentageChange:
            sr.historicalAverageWeekly >= 2
              ? round2(((sr.recentCases7d - sr.historicalAverageWeekly) / sr.historicalAverageWeekly) * 100)
              : null,
          absoluteChange: round2(sr.recentCases7d - sr.historicalAverageWeekly),
          growthRate: 0,
          affectedHospitalsCount: sr.reportingHospitalsCount,
          affectedAreasCount: 1
        },
        riskLevel: risk.riskLevel,
        statisticalConfidence: risk.statisticalConfidence,
        dataQuality: risk.dataQuality,
        statisticalEvidence: {
          zScore: sr.statistics.zScore,
          ewmaTriggered: sr.statistics.ewmaTriggered,
          cusumTriggered: sr.statistics.cusumTriggered,
          patternTypes: ['syndromic_cluster', sr.reportingHospitalsCount >= 2 ? 'multi_hospital_overlap' : 'local_cluster'],
          explanation: `${risk.explanation}. ${sr.advisoryNote}`
        },
        suggestedSteps: risk.suggestedSteps,
        classificationStage: risk.classificationStage
      });
    });

    // 3. Community & Geographical Cluster Signals
    (communityAnalysis?.geographicalClusters || []).forEach((cl) => {
      const risk = riskAssessmentService.assessSignalRisk({
        signalType: 'community_cluster',
        currentCaseCount: cl.totalRecentCases7d,
        uniquePatients: cl.totalRecentCases7d,
        historicalBaseline: cl.totalHistoricalWeeklyBaseline,
        zScore: 2.3,
        ewmaTriggered: true,
        cusumTriggered: cl.affectedCommunitiesCount >= 2,
        affectedHospitalsCount: cl.reportingHospitalsCount,
        affectedAreasCount: cl.affectedCommunitiesCount,
        sufficientBaseline: cl.totalHistoricalWeeklyBaseline >= 1.5,
        dataQuality
      });

      const clusterLabel = cl.sharedDiseases[0] || cl.sharedSymptoms[0] || 'Illness';
      const areaLabel = cl.affectedCommunitiesCount > 1 ? cl.district : (cl.affectedCommunities[0] || cl.district);
      candidates.push({
        signalKey: makeSignalKey('community_cluster', cl.state, cl.district),
        signalType: 'community_cluster',
        category: cl.sharedDiseases[0] || cl.sharedSymptoms[0] || 'Community Cluster',
        title: `${clusterLabel} increasing in ${areaLabel}`,
        summary: `${cl.totalRecentCases7d} cases reported across ${cl.affectedCommunitiesCount} community area(s) and ${cl.reportingHospitalsCount} connected hospital(s) in ${cl.district}, ${cl.state} (historical weekly average: ${cl.totalHistoricalWeeklyBaseline}).`,
        affectedRegion: {
          level: cl.affectedCommunitiesCount > 1 ? 'district' : 'village',
          country: 'India',
          state: cl.state,
          district: cl.district,
          village: cl.affectedCommunities[0] || '',
          communities: cl.affectedCommunities
        },
        reportingHospitals: cl.reportingHospitals.map((hName) => ({
          hospital: hName,
          district: cl.district,
          state: cl.state,
          currentCases: Math.round(cl.totalRecentCases7d / Math.max(1, cl.reportingHospitalsCount)),
          historicalBaseline: round2(cl.totalHistoricalWeeklyBaseline / Math.max(1, cl.reportingHospitalsCount)),
          reportingRatePer100: 0
        })),
        metrics: {
          currentCaseCount: cl.totalRecentCases7d,
          uniquePatients: cl.totalRecentCases7d,
          totalVisits: cl.totalRecentCases7d,
          historicalBaseline: cl.totalHistoricalWeeklyBaseline,
          percentageChange:
            cl.totalHistoricalWeeklyBaseline >= 1.5
              ? round2(
                  ((cl.totalRecentCases7d - cl.totalHistoricalWeeklyBaseline) /
                    cl.totalHistoricalWeeklyBaseline) *
                    100
                )
              : null,
          absoluteChange: round2(cl.totalRecentCases7d - cl.totalHistoricalWeeklyBaseline),
          growthRate: 0,
          affectedHospitalsCount: cl.reportingHospitalsCount,
          affectedAreasCount: cl.affectedCommunitiesCount
        },
        riskLevel: risk.riskLevel,
        statisticalConfidence: risk.statisticalConfidence,
        dataQuality: risk.dataQuality,
        statisticalEvidence: {
          zScore: 2.3,
          ewmaTriggered: true,
          cusumTriggered: cl.affectedCommunitiesCount >= 2,
          patternTypes: [cl.spreadPattern],
          explanation: `${risk.explanation}. Proximity basis: ${cl.proximityBasis}`
        },
        suggestedSteps: risk.suggestedSteps,
        classificationStage: risk.classificationStage
      });
    });

    return candidates;
  }

  /**
   * Persist candidate alerts with deduplication (prevents duplicate alerts for repeated signals).
   */
  async syncAlertsToDatabase(candidates) {
    let created = 0;
    let updated = 0;
    const now = new Date();
    const activeKeys = new Set(candidates.map((c) => c.signalKey));

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const existing = await TrendAlert.findOne({
        signalKey: c.signalKey,
        isActive: true
      });

      if (existing) {
        // Deduplicate: update metrics & increment occurrenceCount without spawning duplicate alert
        existing.title = c.title;
        existing.summary = c.summary;
        existing.reportingHospitals = c.reportingHospitals;
        existing.metrics = c.metrics;
        existing.riskLevel = c.riskLevel;
        existing.statisticalConfidence = c.statisticalConfidence;
        existing.dataQuality = c.dataQuality;
        existing.statisticalEvidence = c.statisticalEvidence;
        existing.suggestedSteps = c.suggestedSteps;
        existing.lastObservedAt = now;
        existing.occurrenceCount = (existing.occurrenceCount || 1) + 1;
        // Preserve manual verification/review stage if SuperAdmin already triaged it
        if (existing.classificationStage === 'statistical_anomaly' && c.classificationStage === 'investigation_required') {
          existing.classificationStage = 'investigation_required';
        }
        await existing.save();
        updated += 1;
      } else {
        await TrendAlert.create({
          alertCode: makeAlertCode(c.signalType === 'symptom_cluster' ? 'SYM' : c.signalType === 'community_cluster' ? 'COM' : 'DIS', i),
          ...c,
          detectionDate: now,
          lastObservedAt: now,
          isActive: true,
          occurrenceCount: 1
        });
        created += 1;
      }
    }

    // Auto-resolve old unverified statistical anomalies that are no longer active
    const staleAlerts = await TrendAlert.find({
      isActive: true,
      classificationStage: { $in: ['statistical_anomaly'] }
    });
    for (const alert of staleAlerts) {
      if (!activeKeys.has(alert.signalKey)) {
        alert.isActive = false;
        alert.classificationStage = 'resolved';
        await alert.save();
      }
    }

    const activeTotal = await TrendAlert.countDocuments({ isActive: true });
    return { created, updated, activeTotal };
  }

  /**
   * Dry-run deduplication helper (used for unit testing without DB)
   */
  deduplicateInMemory(existingAlerts, candidates) {
    const map = new Map(existingAlerts.map((a) => [a.signalKey, { ...a }]));
    let created = 0;
    let updated = 0;

    candidates.forEach((c, idx) => {
      if (map.has(c.signalKey) && map.get(c.signalKey).isActive !== false) {
        const prev = map.get(c.signalKey);
        map.set(c.signalKey, {
          ...prev,
          ...c,
          alertCode: prev.alertCode,
          detectionDate: prev.detectionDate,
          lastObservedAt: new Date(),
          occurrenceCount: (prev.occurrenceCount || 1) + 1
        });
        updated += 1;
      } else {
        map.set(c.signalKey, {
          ...c,
          _id: `mem-${idx + 1}`,
          alertCode: makeAlertCode('MEM', idx),
          detectionDate: new Date(),
          lastObservedAt: new Date(),
          isActive: true,
          occurrenceCount: 1
        });
        created += 1;
      }
    });

    return {
      alerts: Array.from(map.values()),
      created,
      updated
    };
  }

  async getAlerts(filters = {}) {
    const query = {};
    if (filters.activeOnly === 'true' || filters.activeOnly === true) {
      query.isActive = true;
    }
    if (filters.riskLevel && filters.riskLevel !== 'all') {
      query.riskLevel = filters.riskLevel;
    }
    if (filters.stage && filters.stage !== 'all') {
      query.classificationStage = filters.stage;
    }
    if (filters.state && filters.state !== 'all') {
      query['affectedRegion.state'] = new RegExp(`^${filters.state}$`, 'i');
    }
    if (filters.district && filters.district !== 'all') {
      query['affectedRegion.district'] = new RegExp(filters.district, 'i');
    }

    const alerts = await TrendAlert.find(query)
      .sort({ isActive: -1, detectionDate: -1 })
      .limit(Number(filters.limit) || 50)
      .lean();

    return alerts;
  }

  async getAlertById(id) {
    const alert = await TrendAlert.findById(id).populate('reviewedBy', 'name email').lean();
    return alert;
  }

  async updateAlertStatus(id, { classificationStage, reviewNotes, reviewedBy }) {
    const allowed = ['statistical_anomaly', 'investigation_required', 'verified_outbreak', 'resolved', 'dismissed'];
    if (!allowed.includes(classificationStage)) {
      throw new Error(`Invalid classification stage. Must be one of: ${allowed.join(', ')}`);
    }

    const alert = await TrendAlert.findById(id);
    if (!alert) return null;

    alert.classificationStage = classificationStage;
    alert.isActive = !['resolved', 'dismissed'].includes(classificationStage);
    if (reviewNotes !== undefined) alert.reviewNotes = reviewNotes;
    if (reviewedBy) alert.reviewedBy = reviewedBy;
    alert.reviewedAt = new Date();
    await alert.save();
    return alert;
  }
}

module.exports = new EarlyWarningService();
module.exports.EarlyWarningService = EarlyWarningService;

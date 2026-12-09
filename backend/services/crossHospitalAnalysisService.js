const {
  round2,
  mean,
  computePoissonAwareZScore,
  computeSafePercentChange
} = require('./statisticalUtils');
const { toDayKey } = require('./centralAggregationService');

const DAY_MS = 86400000;

class CrossHospitalAnalysisService {
  /**
   * Compare hospitals using volume-adjusted reporting rates and per-hospital historical baselines.
   */
  analyzeHospitals(aggregationResult, options = {}) {
    const { encounters, hospitalDirectory } = aggregationResult;
    const refDate = options.referenceDate
      ? new Date(options.referenceDate)
      : options.endDate
      ? new Date(options.endDate)
      : new Date();
    refDate.setUTCHours(23, 59, 59, 999);

    const lookbackDays = Math.max(30, Math.min(180, Number(options.lookbackDays) || 60));
    const targetDisease = options.disease && options.disease !== 'all' ? options.disease : null;

    const dayKeys = [];
    for (let i = lookbackDays - 1; i >= 0; i--) {
      dayKeys.push(toDayKey(new Date(refDate.getTime() - i * DAY_MS)));
    }
    const dayIndexMap = new Map(dayKeys.map((k, idx) => [k, idx]));

    // Seed all known hospitals from directory so zero-reporting hospitals are visible too
    const hospMap = new Map();
    hospitalDirectory.forEach((h) => {
      hospMap.set(h.hospital.toLowerCase(), {
        hospital: h.hospital,
        district: h.district || 'Unknown District',
        state: h.state || 'Unknown State',
        village: h.village || '',
        doctorCount: h.doctorCount || 0,
        totalVisitsAllTime: 0,
        uniquePatientsSet: new Set(),
        recentVisits7d: 0,
        baselineVisits: 0,
        targetCasesAllTime: 0,
        targetRecent7d: 0,
        targetBaseline: 0,
        dailyAllCounts: new Array(lookbackDays).fill(0),
        dailyTargetCounts: new Array(lookbackDays).fill(0),
        diseaseBreakdown: new Map(),
        lastSubmissionAt: null
      });
    });

    encounters.forEach((e) => {
      const key = e.hospital.toLowerCase();
      if (!hospMap.has(key)) {
        hospMap.set(key, {
          hospital: e.hospital,
          district: e.district,
          state: e.state,
          village: e.village || '',
          doctorCount: 0,
          totalVisitsAllTime: 0,
          uniquePatientsSet: new Set(),
          recentVisits7d: 0,
          baselineVisits: 0,
          targetCasesAllTime: 0,
          targetRecent7d: 0,
          targetBaseline: 0,
          dailyAllCounts: new Array(lookbackDays).fill(0),
          dailyTargetCounts: new Array(lookbackDays).fill(0),
          diseaseBreakdown: new Map(),
          lastSubmissionAt: null
        });
      }

      const h = hospMap.get(key);
      h.totalVisitsAllTime += 1;
      h.uniquePatientsSet.add(e.patientKey);

      if (!h.lastSubmissionAt || e.date.getTime() > h.lastSubmissionAt.getTime()) {
        h.lastSubmissionAt = e.date;
      }

      const daysAgo = (refDate.getTime() - e.date.getTime()) / DAY_MS;
      const isRecent7d = daysAgo >= 0 && daysAgo < 7;
      const isBaseline = daysAgo >= 7 && daysAgo < lookbackDays;

      if (isRecent7d) h.recentVisits7d += 1;
      if (isBaseline) h.baselineVisits += 1;

      const idx = dayIndexMap.get(e.dayKey);
      if (idx !== undefined) {
        h.dailyAllCounts[idx] += 1;
      }

      const matchesTarget = !targetDisease || e.canonicalDisease.toLowerCase() === targetDisease.toLowerCase();
      if (matchesTarget) {
        h.targetCasesAllTime += 1;
        if (isRecent7d) h.targetRecent7d += 1;
        if (isBaseline) h.targetBaseline += 1;
        if (idx !== undefined) h.dailyTargetCounts[idx] += 1;
      }

      if (!h.diseaseBreakdown.has(e.canonicalDisease)) {
        h.diseaseBreakdown.set(e.canonicalDisease, { total: 0, recent7d: 0, baseline: 0 });
      }
      const db = h.diseaseBreakdown.get(e.canonicalDisease);
      db.total += 1;
      if (isRecent7d) db.recent7d += 1;
      if (isBaseline) db.baseline += 1;
    });

    const baselineWeeks = Math.max(1, (lookbackDays - 7) / 7);
    const hospitals = [];

    hospMap.forEach((h) => {
      const splitIdx = Math.max(0, h.dailyTargetCounts.length - 7);
      const currentTargetDaily = h.dailyTargetCounts.slice(splitIdx);
      const baselineTargetDaily = h.dailyTargetCounts.slice(0, splitIdx);

      const zRes = computePoissonAwareZScore(mean(currentTargetDaily), baselineTargetDaily);
      const histWeeklyTargetAvg = h.targetBaseline / baselineWeeks;
      const pctChange = computeSafePercentChange(h.targetRecent7d, histWeeklyTargetAvg, 1.5);

      // Volume-normalized reporting rates (per 100 total hospital visits)
      const currentRatePer100 =
        h.recentVisits7d > 0 ? round2((h.targetRecent7d / h.recentVisits7d) * 100) : 0;
      const historicalRatePer100 =
        h.baselineVisits > 0 ? round2((h.targetBaseline / h.baselineVisits) * 100) : 0;
      const rateDeltaPer100 = round2(currentRatePer100 - historicalRatePer100);

      // Determine if reporting is lagging
      const daysSinceLast = h.lastSubmissionAt
        ? round2((refDate.getTime() - h.lastSubmissionAt.getTime()) / DAY_MS)
        : null;
      const possibleReportingLag = h.totalVisitsAllTime >= 3 && daysSinceLast !== null && daysSinceLast > 5;

      // Top diseases for this hospital
      const topDiseases = Array.from(h.diseaseBreakdown.entries())
        .map(([disease, stats]) => ({
          disease,
          total: stats.total,
          recent7d: stats.recent7d,
          historicalWeeklyAvg: round2(stats.baseline / baselineWeeks),
          sharePctRecent: h.recentVisits7d > 0 ? round2((stats.recent7d / h.recentVisits7d) * 100) : 0
        }))
        .sort((a, b) => b.recent7d - a.recent7d || b.total - a.total)
        .slice(0, 5);

      // Volume-adjusted elevation check: avoids falsely flagging high-volume hospital with normal proportional load
      const isVolumeAdjustedSpike =
        h.targetRecent7d >= 3 &&
        zRes.zScore >= 1.8 &&
        (!targetDisease || historicalRatePer100 === 0 || currentRatePer100 > historicalRatePer100 * 1.35 || rateDeltaPer100 >= 5);

      hospitals.push({
        hospital: h.hospital,
        district: h.district,
        state: h.state,
        village: h.village,
        doctorCount: h.doctorCount,
        uniquePatients: h.uniquePatientsSet.size,
        totalVisits: h.totalVisitsAllTime,
        recentVisits7d: h.recentVisits7d,
        historicalWeeklyVisitAvg: round2(h.baselineVisits / baselineWeeks),
        targetDisease: targetDisease || 'All Conditions',
        currentCases7d: h.targetRecent7d,
        historicalWeeklyBaseline: round2(histWeeklyTargetAvg),
        percentageChange: pctChange.percentageChange,
        isBaselineTooSmall: pctChange.isBaselineTooSmall,
        currentRatePer100Visits: currentRatePer100,
        historicalRatePer100Visits: historicalRatePer100,
        rateDeltaPer100Visits: rateDeltaPer100,
        zScore: zRes.zScore,
        isElevated: isVolumeAdjustedSpike,
        possibleReportingLag,
        daysSinceLastSubmission: daysSinceLast,
        lastSubmissionAt: h.lastSubmissionAt,
        topDiseases
      });
    });

    hospitals.sort((a, b) => b.currentCases7d - a.currentCases7d || b.totalVisits - a.totalVisits);

    // Cross-hospital correlation by disease across hospitals in same district/state
    const crossHospitalSignals = this.detectCrossHospitalCorrelations(encounters, refDate, lookbackDays);

    return {
      methodologyNote:
        'Hospital comparisons adjust raw case counts by each hospital’s total visit volume (rate per 100 visits) and its own historical baseline to avoid mistaking high-volume referral hospitals for localized outbreaks.',
      hospitals,
      crossHospitalSignals
    };
  }

  /**
   * Distinguish single-hospital spikes from synchronized multi-hospital disease surges.
   */
  detectCrossHospitalCorrelations(encounters, refDate, lookbackDays = 60) {
    const baselineWeeks = Math.max(1, (lookbackDays - 7) / 7);
    const diseaseDistrictHospital = new Map();

    encounters.forEach((e) => {
      const key = `${e.canonicalDisease}||${e.state}||${e.district}`;
      if (!diseaseDistrictHospital.has(key)) {
        diseaseDistrictHospital.set(key, {
          disease: e.canonicalDisease,
          state: e.state,
          district: e.district,
          hospitals: new Map()
        });
      }
      const group = diseaseDistrictHospital.get(key);
      if (!group.hospitals.has(e.hospital)) {
        group.hospitals.set(e.hospital, {
          hospital: e.hospital,
          recent7d: 0,
          baseline: 0,
          totalVisitsRecent: 0
        });
      }
      const hRec = group.hospitals.get(e.hospital);
      const daysAgo = (refDate.getTime() - e.date.getTime()) / DAY_MS;
      if (daysAgo >= 0 && daysAgo < 7) {
        hRec.recent7d += 1;
      } else if (daysAgo >= 7 && daysAgo < lookbackDays) {
        hRec.baseline += 1;
      }
    });

    // Compute total recent visits per hospital for denominator
    const hospTotalRecent = new Map();
    encounters.forEach((e) => {
      const daysAgo = (refDate.getTime() - e.date.getTime()) / DAY_MS;
      if (daysAgo >= 0 && daysAgo < 7) {
        hospTotalRecent.set(e.hospital, (hospTotalRecent.get(e.hospital) || 0) + 1);
      }
    });

    const signals = [];
    diseaseDistrictHospital.forEach((group) => {
      const hospStats = Array.from(group.hospitals.values()).map((h) => {
        const histWeekly = h.baseline / baselineWeeks;
        const totRecent = hospTotalRecent.get(h.hospital) || h.recent7d || 1;
        const elevated = h.recent7d >= 3 && h.recent7d >= Math.max(histWeekly * 1.6, histWeekly + 2);
        return {
          hospital: h.hospital,
          recent7d: h.recent7d,
          historicalWeeklyBaseline: round2(histWeekly),
          reportingRatePer100: round2((h.recent7d / totRecent) * 100),
          elevated
        };
      });

      const elevatedHospitals = hospStats.filter((h) => h.elevated);
      const activeHospitals = hospStats.filter((h) => h.recent7d > 0);
      const totalRecent = hospStats.reduce((s, h) => s + h.recent7d, 0);
      const totalHistWeekly = hospStats.reduce((s, h) => s + h.historicalWeeklyBaseline, 0);

      if (elevatedHospitals.length >= 2) {
        signals.push({
          patternScope: 'multi_hospital_synchronized',
          disease: group.disease,
          state: group.state,
          district: group.district,
          elevatedHospitalsCount: elevatedHospitals.length,
          reportingHospitalsCount: activeHospitals.length,
          totalRecentCases7d: totalRecent,
          totalHistoricalWeeklyBaseline: round2(totalHistWeekly),
          hospitals: hospStats.filter((h) => h.recent7d > 0)
        });
      } else if (elevatedHospitals.length === 1 && totalRecent >= 4) {
        signals.push({
          patternScope: 'single_hospital_isolated',
          disease: group.disease,
          state: group.state,
          district: group.district,
          elevatedHospitalsCount: 1,
          reportingHospitalsCount: activeHospitals.length,
          totalRecentCases7d: totalRecent,
          totalHistoricalWeeklyBaseline: round2(totalHistWeekly),
          hospitals: hospStats.filter((h) => h.recent7d > 0)
        });
      }
    });

    return signals.sort((a, b) => {
      if (a.patternScope !== b.patternScope) {
        return a.patternScope === 'multi_hospital_synchronized' ? -1 : 1;
      }
      return b.totalRecentCases7d - a.totalRecentCases7d;
    });
  }
}

module.exports = new CrossHospitalAnalysisService();
module.exports.CrossHospitalAnalysisService = CrossHospitalAnalysisService;

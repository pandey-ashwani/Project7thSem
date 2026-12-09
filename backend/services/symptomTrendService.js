const {
  round2,
  mean,
  computePoissonAwareZScore,
  computeEWMA,
  computeCUSUM,
  computeSafePercentChange
} = require('./statisticalUtils');
const { toDayKey } = require('./centralAggregationService');

const DAY_MS = 86400000;

class SymptomTrendService {
  /**
   * Syndromic surveillance across connected hospitals without auto-diagnosing diseases.
   */
  analyzeSymptoms(aggregationResult, options = {}) {
    const { encounters } = aggregationResult;
    const refDate = options.referenceDate
      ? new Date(options.referenceDate)
      : options.endDate
      ? new Date(options.endDate)
      : new Date();
    refDate.setUTCHours(23, 59, 59, 999);

    const lookbackDays = Math.max(30, Math.min(180, Number(options.lookbackDays) || 60));
    const startMs = refDate.getTime() - (lookbackDays - 1) * DAY_MS;

    const dayKeys = [];
    for (let i = lookbackDays - 1; i >= 0; i--) {
      dayKeys.push(toDayKey(new Date(refDate.getTime() - i * DAY_MS)));
    }
    const dayIndexMap = new Map(dayKeys.map((k, idx) => [k, idx]));

    const symptomMap = new Map();
    const syndromeRegionMap = new Map();

    encounters.forEach((e) => {
      const symptoms = Array.isArray(e.symptoms) ? e.symptoms : [];
      if (symptoms.length === 0) return;

      symptoms.forEach((sym) => {
        if (!symptomMap.has(sym)) {
          symptomMap.set(sym, {
            symptom: sym,
            events: [],
            coSymptoms: new Map(),
            hospitals: new Map(),
            districts: new Map()
          });
        }
        const entry = symptomMap.get(sym);
        entry.events.push(e);

        symptoms.forEach((other) => {
          if (other !== sym) {
            entry.coSymptoms.set(other, (entry.coSymptoms.get(other) || 0) + 1);
          }
        });

        const hKey = e.hospital;
        if (!entry.hospitals.has(hKey)) {
          entry.hospitals.set(hKey, {
            hospital: e.hospital,
            district: e.district,
            state: e.state,
            total: 0,
            recent7d: 0,
            baseline: 0
          });
        }
        const hRec = entry.hospitals.get(hKey);
        hRec.total += 1;

        const daysAgo = (refDate.getTime() - e.date.getTime()) / DAY_MS;
        if (daysAgo >= 0 && daysAgo < 7) {
          hRec.recent7d += 1;
        } else if (daysAgo >= 7 && daysAgo < lookbackDays) {
          hRec.baseline += 1;
        }

        const dKey = `${e.state}|${e.district}`;
        if (!entry.districts.has(dKey)) {
          entry.districts.set(dKey, {
            district: e.district,
            state: e.state,
            recent7d: 0,
            baseline: 0,
            hospitalsRecent: new Set()
          });
        }
        const dRec = entry.districts.get(dKey);
        if (daysAgo >= 0 && daysAgo < 7) {
          dRec.recent7d += 1;
          dRec.hospitalsRecent.add(e.hospital);
        } else if (daysAgo >= 7 && daysAgo < lookbackDays) {
          dRec.baseline += 1;
        }
      });

      // Regional syndromic grouping (e.g. Acute Febrile Syndrome across hospitals in same district/state)
      const syndromes = Array.isArray(e.syndromes) ? e.syndromes : [];
      syndromes.forEach((syn) => {
        const regKey = `${syn}||${e.state}||${e.district}`;
        if (!syndromeRegionMap.has(regKey)) {
          syndromeRegionMap.set(regKey, {
            syndrome: syn,
            state: e.state,
            district: e.district,
            dailyCounts: new Array(lookbackDays).fill(0),
            uniqueRecentPatients: new Set(),
            hospitalsRecent: new Map(),
            symptomCountsRecent: new Map(),
            totalEvents: 0
          });
        }
        const sr = syndromeRegionMap.get(regKey);
        sr.totalEvents += 1;
        const idx = dayIndexMap.get(e.dayKey);
        if (idx !== undefined) {
          sr.dailyCounts[idx] += 1;
        }
        const daysAgo = (refDate.getTime() - e.date.getTime()) / DAY_MS;
        if (daysAgo >= 0 && daysAgo < 7) {
          sr.uniqueRecentPatients.add(e.patientKey);
          sr.hospitalsRecent.set(e.hospital, (sr.hospitalsRecent.get(e.hospital) || 0) + 1);
          symptoms.forEach((s) => {
            sr.symptomCountsRecent.set(s, (sr.symptomCountsRecent.get(s) || 0) + 1);
          });
        }
      });
    });

    const symptomSummaries = [];
    symptomMap.forEach((entry) => {
      const dailyCounts = new Array(lookbackDays).fill(0);
      const uniquePatients = new Set();

      entry.events.forEach((e) => {
        uniquePatients.add(e.patientKey);
        const idx = dayIndexMap.get(e.dayKey);
        if (idx !== undefined) dailyCounts[idx] += 1;
      });

      const splitIdx = Math.max(0, dailyCounts.length - 7);
      const currentSlice = dailyCounts.slice(splitIdx);
      const baselineSlice = dailyCounts.slice(0, splitIdx);

      const weeklyCases = currentSlice.reduce((a, b) => a + b, 0);
      const historicalWeeklyAvg = mean(baselineSlice) * 7;
      const zRes = computePoissonAwareZScore(mean(currentSlice), baselineSlice);
      const ewmaRes = computeEWMA(dailyCounts, splitIdx);
      const cusumRes = computeCUSUM(dailyCounts, splitIdx);
      const pctRes = computeSafePercentChange(weeklyCases, historicalWeeklyAvg, 2.0);

      const recentHospitals = Array.from(entry.hospitals.values()).filter((h) => h.recent7d > 0);
      const multiHospitalCluster = recentHospitals.length >= 2;

      const anomalyDetected =
        weeklyCases >= 4 &&
        (zRes.zScore >= 1.8 || ewmaRes.triggered || cusumRes.triggered) &&
        (multiHospitalCluster || weeklyCases >= 6);

      const topCoSymptoms = Array.from(entry.coSymptoms.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => ({ symptom: name, count }));

      const regionalBreakdown = Array.from(entry.districts.values())
        .filter((d) => d.recent7d > 0)
        .map((d) => ({
          district: d.district,
          state: d.state,
          recentCases7d: d.recent7d,
          reportingHospitalsCount: d.hospitalsRecent.size,
          reportingHospitals: Array.from(d.hospitalsRecent)
        }))
        .sort((a, b) => b.recentCases7d - a.recentCases7d);

      symptomSummaries.push({
        symptom: entry.symptom,
        surveillanceMode: 'syndromic_surveillance',
        isConfirmedDiagnosis: false,
        totalReports: entry.events.length,
        uniquePatients: uniquePatients.size,
        weeklyReports: weeklyCases,
        historicalAverageWeekly: round2(historicalWeeklyAvg),
        percentageChange: pctRes.percentageChange,
        isBaselineTooSmall: pctRes.isBaselineTooSmall,
        reportingHospitalsCount: recentHospitals.length,
        reportingHospitals: recentHospitals.map((h) => ({
          hospital: h.hospital,
          district: h.district,
          state: h.state,
          recentCases7d: h.recent7d
        })),
        coOccurringSymptoms: topCoSymptoms,
        regionalBreakdown,
        multiHospitalSignal: multiHospitalCluster,
        anomalyDetected,
        statistics: {
          zScore: zRes.zScore,
          ewmaTriggered: ewmaRes.triggered,
          cusumTriggered: cusumRes.triggered
        },
        dailySeries: dayKeys.map((date, idx) => ({
          date,
          reports: dailyCounts[idx]
        }))
      });
    });

    symptomSummaries.sort((a, b) => {
      if (a.anomalyDetected !== b.anomalyDetected) return a.anomalyDetected ? -1 : 1;
      return b.weeklyReports - a.weeklyReports;
    });

    // Regional cross-hospital syndromic clusters (even when symptoms differ slightly, e.g. fever+headache & fever+fatigue)
    const syndromicSignals = [];
    syndromeRegionMap.forEach((sr) => {
      const splitIdx = Math.max(0, sr.dailyCounts.length - 7);
      const currentSlice = sr.dailyCounts.slice(splitIdx);
      const baselineSlice = sr.dailyCounts.slice(0, splitIdx);
      const recentCases = currentSlice.reduce((a, b) => a + b, 0);
      const histWeeklyAvg = mean(baselineSlice) * 7;

      const zRes = computePoissonAwareZScore(mean(currentSlice), baselineSlice);
      const ewmaRes = computeEWMA(sr.dailyCounts, splitIdx);
      const cusumRes = computeCUSUM(sr.dailyCounts, splitIdx);
      const hospitalsCount = sr.hospitalsRecent.size;

      // Cross-hospital syndromic signal detection
      if (recentCases >= 5 && (hospitalsCount >= 2 || zRes.zScore >= 2.0) && (zRes.zScore >= 1.5 || ewmaRes.triggered || cusumRes.triggered || recentCases >= Math.max(8, histWeeklyAvg * 1.8))) {
        syndromicSignals.push({
          syndrome: sr.syndrome,
          district: sr.district,
          state: sr.state,
          surveillanceMode: 'syndromic_surveillance',
          isConfirmedDiagnosis: false,
          recentCases7d: recentCases,
          uniquePatients7d: sr.uniqueRecentPatients.size,
          historicalAverageWeekly: round2(histWeeklyAvg),
          reportingHospitalsCount: hospitalsCount,
          reportingHospitals: Array.from(sr.hospitalsRecent.entries()).map(([hospital, count]) => ({
            hospital,
            cases7d: count
          })),
          associatedSymptoms: Array.from(sr.symptomCountsRecent.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([symptom, count]) => ({ symptom, count })),
          statistics: {
            zScore: zRes.zScore,
            ewmaTriggered: ewmaRes.triggered,
            cusumTriggered: cusumRes.triggered
          },
          advisoryNote:
            'Syndromic pattern observed across reporting facilities; clinical confirmation and laboratory testing required before diagnosing.'
        });
      }
    });

    syndromicSignals.sort((a, b) => b.recentCases7d - a.recentCases7d);

    return {
      surveillanceDisclaimer:
        'Symptom-based surveillance identifies shared clinical presentations early for investigation and does NOT automatically diagnose a specific disease.',
      symptoms: symptomSummaries,
      syndromicSignals,
      anomalousSymptomsCount: symptomSummaries.filter((s) => s.anomalyDetected).length,
      activeSyndromicSignalsCount: syndromicSignals.length,
      windowStart: new Date(startMs).toISOString()
    };
  }
}

module.exports = new SymptomTrendService();
module.exports.SymptomTrendService = SymptomTrendService;

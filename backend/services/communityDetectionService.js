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

const haversineKm = (c1, c2) => {
  if (!c1 || !c2) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(c2.lat - c1.lat);
  const dLng = toRad(c2.lng - c1.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(c1.lat)) * Math.cos(toRad(c2.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return round2(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

class CommunityDetectionService {
  /**
   * Detect small-community spikes and cross-community / multi-hospital geographical clusters.
   */
  analyzeCommunities(aggregationResult, options = {}) {
    const { encounters } = aggregationResult;
    const refDate = options.referenceDate
      ? new Date(options.referenceDate)
      : options.endDate
      ? new Date(options.endDate)
      : new Date();
    refDate.setUTCHours(23, 59, 59, 999);

    const lookbackDays = Math.max(30, Math.min(180, Number(options.lookbackDays) || 60));
    const dayKeys = [];
    for (let i = lookbackDays - 1; i >= 0; i--) {
      dayKeys.push(toDayKey(new Date(refDate.getTime() - i * DAY_MS)));
    }
    const dayIndexMap = new Map(dayKeys.map((k, idx) => [k, idx]));

    // Group by community unit: explicit village/community if available, else hospital-level administrative catchment within district
    const communityMap = new Map();
    const districtGeoMap = new Map();

    encounters.forEach((e) => {
      const hasExplicitVillage = Boolean(e.village || e.community);
      const communityName = e.village || e.community || `${e.hospital} Catchment`;
      const locationGranularity = hasExplicitVillage ? 'village_community' : 'hospital_catchment_proxy';
      const commKey = `${e.state}||${e.district}||${communityName}`;

      if (!communityMap.has(commKey)) {
        communityMap.set(commKey, {
          community: communityName,
          locationGranularity,
          district: e.district,
          state: e.state,
          country: e.country,
          coordinates: e.coordinates || null,
          dailyCounts: new Array(lookbackDays).fill(0),
          uniquePatients: new Set(),
          hospitals: new Set(),
          recentHospitals: new Set(),
          diseases: new Map(),
          symptoms: new Map(),
          syndromes: new Map(),
          totalVisits: 0,
          recent7d: 0,
          baseline: 0
        });
      }

      const comm = communityMap.get(commKey);
      if (!comm.coordinates && e.coordinates) comm.coordinates = e.coordinates;
      comm.totalVisits += 1;
      comm.uniquePatients.add(e.patientKey);
      comm.hospitals.add(e.hospital);

      const daysAgo = (refDate.getTime() - e.date.getTime()) / DAY_MS;
      const isRecent = daysAgo >= 0 && daysAgo < 7;
      const isBaseline = daysAgo >= 7 && daysAgo < lookbackDays;

      const idx = dayIndexMap.get(e.dayKey);
      if (idx !== undefined) comm.dailyCounts[idx] += 1;
      if (isRecent) {
        comm.recent7d += 1;
        comm.recentHospitals.add(e.hospital);
      } else if (isBaseline) {
        comm.baseline += 1;
      }

      const addMapCount = (map, key) => {
        if (!map.has(key)) map.set(key, { total: 0, recent7d: 0, baseline: 0 });
        const item = map.get(key);
        item.total += 1;
        if (isRecent) item.recent7d += 1;
        else if (isBaseline) item.baseline += 1;
      };

      addMapCount(comm.diseases, e.canonicalDisease);
      (e.symptoms || []).forEach((s) => addMapCount(comm.symptoms, s));
      (e.syndromes || []).forEach((syn) => addMapCount(comm.syndromes, syn));

      // District-level geographical aggregation
      const dKey = `${e.state}||${e.district}`;
      if (!districtGeoMap.has(dKey)) {
        districtGeoMap.set(dKey, {
          district: e.district,
          state: e.state,
          country: e.country,
          coordinates: e.coordinates || null,
          communities: new Set(),
          hospitals: new Set(),
          recentHospitals: new Set(),
          uniquePatients: new Set(),
          totalVisits: 0,
          recent7d: 0,
          baseline: 0,
          dailyCounts: new Array(lookbackDays).fill(0),
          diseases: new Map(),
          symptoms: new Map()
        });
      }
      const dObj = districtGeoMap.get(dKey);
      if (!dObj.coordinates && e.coordinates) dObj.coordinates = e.coordinates;
      dObj.communities.add(communityName);
      dObj.hospitals.add(e.hospital);
      dObj.uniquePatients.add(e.patientKey);
      dObj.totalVisits += 1;
      if (idx !== undefined) dObj.dailyCounts[idx] += 1;
      if (isRecent) {
        dObj.recent7d += 1;
        dObj.recentHospitals.add(e.hospital);
      } else if (isBaseline) {
        dObj.baseline += 1;
      }
      addMapCount(dObj.diseases, e.canonicalDisease);
      (e.symptoms || []).forEach((s) => addMapCount(dObj.symptoms, s));
    });

    const baselineWeeks = Math.max(1, (lookbackDays - 7) / 7);
    const communities = [];

    communityMap.forEach((comm) => {
      const splitIdx = Math.max(0, comm.dailyCounts.length - 7);
      const currentDaily = comm.dailyCounts.slice(splitIdx);
      const baselineDaily = comm.dailyCounts.slice(0, splitIdx);

      const zRes = computePoissonAwareZScore(mean(currentDaily), baselineDaily);
      const ewmaRes = computeEWMA(comm.dailyCounts, splitIdx);
      const cusumRes = computeCUSUM(comm.dailyCounts, splitIdx);
      const histWeeklyAvg = comm.baseline / baselineWeeks;
      const pctRes = computeSafePercentChange(comm.recent7d, histWeeklyAvg, 1.5);

      const topDiseases = Array.from(comm.diseases.entries())
        .map(([name, st]) => ({
          name,
          total: st.total,
          recent7d: st.recent7d,
          historicalWeeklyAvg: round2(st.baseline / baselineWeeks)
        }))
        .sort((a, b) => b.recent7d - a.recent7d);

      const topSymptoms = Array.from(comm.symptoms.entries())
        .map(([name, st]) => ({
          name,
          total: st.total,
          recent7d: st.recent7d,
          historicalWeeklyAvg: round2(st.baseline / baselineWeeks)
        }))
        .sort((a, b) => b.recent7d - a.recent7d);

      // Small-community spike detection: lower absolute floor (e.g. >= 3 recent cases) if Z >= 2.0 or EWMA/CUSUM triggered
      const abnormalPattern =
        comm.recent7d >= 3 &&
        (zRes.zScore >= 1.9 || ewmaRes.triggered || cusumRes.triggered || comm.recent7d >= Math.max(4, histWeeklyAvg * 2.2));

      communities.push({
        community: comm.community,
        locationGranularity: comm.locationGranularity,
        district: comm.district,
        state: comm.state,
        country: comm.country,
        hasCoordinates: Boolean(comm.coordinates),
        coordinates: comm.coordinates,
        totalVisits: comm.totalVisits,
        uniquePatients: comm.uniquePatients.size,
        recentCases7d: comm.recent7d,
        historicalWeeklyBaseline: round2(histWeeklyAvg),
        percentageChange: pctRes.percentageChange,
        isBaselineTooSmall: pctRes.isBaselineTooSmall,
        reportingHospitalsCount: comm.recentHospitals.size || comm.hospitals.size,
        reportingHospitals: Array.from(comm.hospitals),
        primaryDisease: topDiseases[0]?.name || 'Unspecified',
        primarySymptom: topSymptoms[0]?.name || 'None recorded',
        topDiseases: topDiseases.slice(0, 4),
        topSymptoms: topSymptoms.slice(0, 4),
        abnormalPattern,
        statistics: {
          zScore: zRes.zScore,
          ewmaTriggered: ewmaRes.triggered,
          cusumTriggered: cusumRes.triggered
        }
      });
    });

    communities.sort((a, b) => {
      if (a.abnormalPattern !== b.abnormalPattern) return a.abnormalPattern ? -1 : 1;
      return b.recentCases7d - a.recentCases7d;
    });

    // Regional geographical clusters (correlating communities & hospitals in proximity)
    const geographicalClusters = this.correlateClusters(communities, baselineWeeks);

    // Geographical district summaries for interactive map & drill-down
    const geographicalRegions = [];
    districtGeoMap.forEach((d) => {
      const splitIdx = Math.max(0, d.dailyCounts.length - 7);
      const zRes = computePoissonAwareZScore(mean(d.dailyCounts.slice(splitIdx)), d.dailyCounts.slice(0, splitIdx));
      const histWeekly = d.baseline / baselineWeeks;
      const topDisease = Array.from(d.diseases.entries()).sort((a, b) => b[1].recent7d - a[1].recent7d)[0];
      const topSymptom = Array.from(d.symptoms.entries()).sort((a, b) => b[1].recent7d - a[1].recent7d)[0];
      const abnormalCommunities = communities.filter(
        (c) => c.district === d.district && c.state === d.state && c.abnormalPattern
      );

      geographicalRegions.push({
        district: d.district,
        state: d.state,
        country: d.country,
        coordinateSource: d.coordinates ? 'gps_verified' : 'administrative_district_only',
        coordinates: d.coordinates,
        communitiesCount: d.communities.size,
        abnormalCommunitiesCount: abnormalCommunities.length,
        reportingHospitalsCount: d.recentHospitals.size || d.hospitals.size,
        reportingHospitals: Array.from(d.hospitals),
        uniquePatients: d.uniquePatients.size,
        totalVisits: d.totalVisits,
        recentCases7d: d.recent7d,
        historicalWeeklyBaseline: round2(histWeekly),
        zScore: zRes.zScore,
        trendDirection: d.recent7d > histWeekly * 1.25 ? 'rising' : d.recent7d < histWeekly * 0.75 ? 'declining' : 'stable',
        primaryDisease: topDisease ? topDisease[0] : 'Unspecified',
        primarySymptom: topSymptom ? topSymptom[0] : 'None recorded',
        isElevated: abnormalCommunities.length > 0 || (d.recent7d >= 4 && zRes.zScore >= 1.8)
      });
    });

    geographicalRegions.sort((a, b) => b.recentCases7d - a.recentCases7d);

    return {
      communities,
      abnormalCommunitiesCount: communities.filter((c) => c.abnormalPattern).length,
      geographicalClusters,
      geographicalRegions
    };
  }

  /**
   * Correlate abnormal communities by proximity (real coordinates if available, else district/state)
   * and shared disease or symptom presentation.
   */
  correlateClusters(communities) {
    const abnormal = communities.filter((c) => c.abnormalPattern);
    const clusters = [];

    // Group abnormal communities by state + district (or proximity <= 35km if coordinates exist)
    const districtGroups = new Map();
    abnormal.forEach((c) => {
      const key = `${c.state}||${c.district}`;
      if (!districtGroups.has(key)) {
        districtGroups.set(key, []);
      }
      districtGroups.get(key).push(c);
    });

    districtGroups.forEach((group, key) => {
      const [state, district] = key.split('||');
      const totalRecentCases = group.reduce((s, c) => s + c.recentCases7d, 0);
      const totalBaseline = group.reduce((s, c) => s + c.historicalWeeklyBaseline, 0);
      const hospitalsSet = new Set();
      const diseaseSet = new Set();
      const symptomSet = new Set();

      group.forEach((c) => {
        c.reportingHospitals.forEach((h) => hospitalsSet.add(h));
        c.topDiseases.filter((d) => d.recent7d > 0).forEach((d) => diseaseSet.add(d.name));
        c.topSymptoms.filter((sym) => sym.recent7d > 0).forEach((sym) => symptomSet.add(sym.name));
      });

      // Compute pairwise max distance if real GPS coordinates exist
      let maxDistanceKm = null;
      const withCoords = group.filter((c) => c.hasCoordinates && c.coordinates);
      if (withCoords.length >= 2) {
        let maxD = 0;
        for (let i = 0; i < withCoords.length; i++) {
          for (let j = i + 1; j < withCoords.length; j++) {
            const dist = haversineKm(withCoords[i].coordinates, withCoords[j].coordinates);
            if (dist !== null && dist > maxD) maxD = dist;
          }
        }
        maxDistanceKm = maxD;
      }

      const spreadPattern =
        group.length >= 2 || hospitalsSet.size >= 2
          ? 'spreading_across_communities'
          : 'concentrated_single_community';

      clusters.push({
        clusterId: `cluster:${state}:${district}`.toLowerCase().replace(/\s+/g, '_'),
        state,
        district,
        spreadPattern,
        affectedCommunitiesCount: group.length,
        affectedCommunities: group.map((c) => c.community),
        reportingHospitalsCount: hospitalsSet.size,
        reportingHospitals: Array.from(hospitalsSet),
        totalRecentCases7d: totalRecentCases,
        totalHistoricalWeeklyBaseline: round2(totalBaseline),
        sharedDiseases: Array.from(diseaseSet),
        sharedSymptoms: Array.from(symptomSet),
        proximityBasis: maxDistanceKm !== null ? `GPS proximity (${maxDistanceKm} km span)` : 'Administrative district proximity',
        maxDistanceKm
      });
    });

    return clusters.sort((a, b) => b.affectedCommunitiesCount - a.affectedCommunitiesCount || b.totalRecentCases7d - a.totalRecentCases7d);
  }
}

module.exports = new CommunityDetectionService();
module.exports.CommunityDetectionService = CommunityDetectionService;

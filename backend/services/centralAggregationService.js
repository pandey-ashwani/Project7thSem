const crypto = require('crypto');
const { Patient, Admin, Doctor } = require('../models');

const hashPatientKey = (rawKey) =>
  crypto.createHash('sha256').update(String(rawKey)).digest('hex').slice(0, 16);

// Canonical disease normalization dictionary (non-destructive: original records untouched)
const DISEASE_SYNONYMS = [
  { canonical: 'Dengue', patterns: [/\bdengue\b/i, /\bdhf\b/i, /\bbreakbone\b/i], isConfirmedCategory: true },
  { canonical: 'Malaria', patterns: [/\bmalaria\b/i, /\bfalciparum\b/i, /\bvivax\b/i], isConfirmedCategory: true },
  { canonical: 'Typhoid', patterns: [/\btyphoid\b/i, /\benteric fever\b/i], isConfirmedCategory: true },
  { canonical: 'COVID-19', patterns: [/\bcovid\b/i, /\bcovid-19\b/i, /\bsars-cov-2\b/i, /\bcoronavirus\b/i], isConfirmedCategory: true },
  { canonical: 'Influenza-Like Illness', patterns: [/\binfluenza\b/i, /\bflu\b/i, /\bh1n1\b/i, /\bili\b/i], isConfirmedCategory: true },
  { canonical: 'Chikungunya', patterns: [/\bchikungunya\b/i], isConfirmedCategory: true },
  { canonical: 'Acute Gastroenteritis', patterns: [/\bgastroenteritis\b/i, /\bcholera\b/i, /\bdysentery\b/i, /\bfood poisoning\b/i], isConfirmedCategory: true },
  { canonical: 'Viral Fever', patterns: [/\bviral fever\b/i, /\bviral pyrexia\b/i], isConfirmedCategory: true },
  { canonical: 'Pneumonia', patterns: [/\bpneumonia\b/i, /\blrti\b/i, /\bchest infection\b/i], isConfirmedCategory: true },
  { canonical: 'Tuberculosis', patterns: [/\btuberculosis\b/i, /\btb\b/i], isConfirmedCategory: true },
  { canonical: 'Jaundice / Hepatitis', patterns: [/\bjaundice\b/i, /\bhepatitis\b/i], isConfirmedCategory: true },
  { canonical: 'Leptospirosis', patterns: [/\bleptospirosis\b/i], isConfirmedCategory: true },
  { canonical: 'Measles', patterns: [/\bmeasles\b/i, /\brubeola\b/i], isConfirmedCategory: true },
  { canonical: 'Hypertension', patterns: [/\bhypertension\b/i, /\bhigh bp\b/i], isConfirmedCategory: true },
  { canonical: 'Diabetes', patterns: [/\bdiabetes\b/i, /\bhyperglycemia\b/i], isConfirmedCategory: true }
];

// Symptom extraction & normalization dictionary
const SYMPTOM_PATTERNS = [
  { canonical: 'Fever', patterns: [/\bfever\b/i, /\bhigh fever\b/i, /\bpyrexia\b/i, /\bfebrile\b/i, /\btemperature\b/i] },
  { canonical: 'Headache', patterns: [/\bheadache\b/i, /\bmigraine\b/i, /\bhead pain\b/i, /\bcephalalgia\b/i] },
  { canonical: 'Body Pain', patterns: [/\bbody pain\b/i, /\bbody ache\b/i, /\bmyalgia\b/i, /\bmuscle pain\b/i] },
  { canonical: 'Fatigue', patterns: [/\bfatigue\b/i, /\bweakness\b/i, /\blethargy\b/i, /\btiredness\b/i, /\bmalaise\b/i] },
  { canonical: 'Cough', patterns: [/\bcough\b/i, /\bdry cough\b/i, /\bproductive cough\b/i] },
  { canonical: 'Sore Throat', patterns: [/\bsore throat\b/i, /\bthroat pain\b/i, /\bpharyngitis\b/i] },
  { canonical: 'Breathlessness', patterns: [/\bbreathlessness\b/i, /\bshortness of breath\b/i, /\bdyspnea\b/i, /\bbreathing difficulty\b/i] },
  { canonical: 'Vomiting', patterns: [/\bvomiting\b/i, /\bnausea\b/i, /\bemesis\b/i] },
  { canonical: 'Diarrhea', patterns: [/\bdiarrhea\b/i, /\bdiarrhoea\b/i, /\bloose motion/i, /\bwatery stool/i] },
  { canonical: 'Joint Pain', patterns: [/\bjoint pain\b/i, /\barthralgia\b/i] },
  { canonical: 'Rash', patterns: [/\brash\b/i, /\bskin rash\b/i, /\beruption\b/i, /\bpetechiae\b/i] },
  { canonical: 'Chills', patterns: [/\bchills\b/i, /\brigors\b/i, /\bshivering\b/i] },
  { canonical: 'Abdominal Pain', patterns: [/\babdominal pain\b/i, /\bstomach pain\b/i, /\bgastric\b/i] },
  { canonical: 'Chest Pain', patterns: [/\bchest pain\b/i] },
  { canonical: 'Dizziness', patterns: [/\bdizziness\b/i, /\bvertigo\b/i, /\bgiddiness\b/i] }
];

const SYNDROME_RULES = [
  {
    syndrome: 'Acute Febrile Syndrome',
    requiredAny: ['Fever'],
    supporting: ['Headache', 'Body Pain', 'Fatigue', 'Chills', 'Joint Pain']
  },
  {
    syndrome: 'Acute Respiratory Syndrome',
    requiredAny: ['Cough', 'Breathlessness', 'Sore Throat'],
    supporting: ['Fever', 'Fatigue', 'Headache', 'Chest Pain']
  },
  {
    syndrome: 'Gastrointestinal Syndrome',
    requiredAny: ['Diarrhea', 'Vomiting'],
    supporting: ['Abdominal Pain', 'Fever', 'Fatigue']
  },
  {
    syndrome: 'Febrile Rash / Vector Syndrome',
    requiredAny: ['Rash'],
    supporting: ['Fever', 'Joint Pain', 'Headache', 'Body Pain']
  }
];

const GENERIC_LABELS = new Set([
  '',
  'general',
  'general checkup',
  'general consultation',
  'routine medical checkup',
  'routine checkup',
  'consultation',
  'checkup',
  'unknown',
  'n/a'
]);

const toTitleCase = (str) => {
  if (!str) return '';
  return String(str)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
};

const cleanStr = (val, fallback = '') => {
  const s = val ? String(val).trim() : '';
  return s || fallback;
};

const toDayKey = (date) => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const normalizeDiseaseLabel = (rawDisease, diagnosisConfirmed = false) => {
  const raw = cleanStr(rawDisease, 'Unspecified');
  const lower = raw.toLowerCase();

  for (const rule of DISEASE_SYNONYMS) {
    if (rule.patterns.some((re) => re.test(raw))) {
      return {
        canonicalDisease: rule.canonical,
        isConfirmedCategory: true,
        isGeneric: false,
        rawLabel: raw
      };
    }
  }

  // Check if the label is purely a list of symptoms rather than a confirmed disease
  const extracted = extractSymptomsFromText(raw);
  if (extracted.length > 0 && !diagnosisConfirmed) {
    return {
      canonicalDisease: `Syndromic: ${extracted[0]}`,
      isConfirmedCategory: false,
      isGeneric: false,
      isSymptomOnlyLabel: true,
      rawLabel: raw
    };
  }

  if (GENERIC_LABELS.has(lower)) {
    return {
      canonicalDisease: 'Unspecified / General Checkup',
      isConfirmedCategory: false,
      isGeneric: true,
      rawLabel: raw
    };
  }

  return {
    canonicalDisease: toTitleCase(raw),
    isConfirmedCategory: Boolean(diagnosisConfirmed) || extracted.length === 0,
    isGeneric: false,
    rawLabel: raw
  };
};

const extractSymptomsFromText = (text) => {
  if (!text) return [];
  const str = String(text);
  const found = new Set();

  SYMPTOM_PATTERNS.forEach((rule) => {
    if (rule.patterns.some((re) => re.test(str))) {
      found.add(rule.canonical);
    }
  });

  // Also parse comma/semicolon-separated tokens if not matched by dictionary
  if (found.size === 0 && /[,;/+]/.test(str)) {
    str
      .split(/[,;/+]+/)
      .map((t) => toTitleCase(t))
      .filter((t) => t.length >= 3 && !GENERIC_LABELS.has(t.toLowerCase()))
      .forEach((t) => found.add(t));
  }

  return Array.from(found);
};

const extractVisitSymptoms = (explicitSymptoms, diseaseText, notesText, rxNotesList = []) => {
  const found = new Set();

  if (Array.isArray(explicitSymptoms)) {
    explicitSymptoms.forEach((s) => {
      const matched = extractSymptomsFromText(s);
      if (matched.length > 0) {
        matched.forEach((m) => found.add(m));
      } else if (cleanStr(s)) {
        found.add(toTitleCase(s));
      }
    });
  }

  extractSymptomsFromText(diseaseText).forEach((s) => found.add(s));
  extractSymptomsFromText(notesText).forEach((s) => found.add(s));
  rxNotesList.forEach((n) => extractSymptomsFromText(n).forEach((s) => found.add(s)));

  // Infer Fever if disease is febrile illness and no explicit symptom listed
  const lowerDisease = cleanStr(diseaseText).toLowerCase();
  if (found.size === 0 && /\b(viral fever|dengue|malaria|typhoid|chikungunya|influenza|flu)\b/i.test(lowerDisease)) {
    found.add('Fever');
  }

  return Array.from(found);
};

const classifySyndromes = (symptoms) => {
  if (!Array.isArray(symptoms) || symptoms.length === 0) return [];
  const symSet = new Set(symptoms);
  const matched = [];

  SYNDROME_RULES.forEach((rule) => {
    const hasPrimary = rule.requiredAny.some((s) => symSet.has(s));
    if (hasPrimary) {
      matched.push(rule.syndrome);
    }
  });

  return matched;
};

const hasValidCoordinates = (coords) => {
  return (
    coords &&
    typeof coords.lat === 'number' &&
    typeof coords.lng === 'number' &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    Math.abs(coords.lat) <= 90 &&
    Math.abs(coords.lng) <= 180 &&
    !(coords.lat === 0 && coords.lng === 0)
  );
};

class CentralAggregationService {
  /**
   * Load raw records from MongoDB or use an injected test dataset
   */
  async loadRawRecords(injectedDataset = null) {
    if (injectedDataset) {
      return {
        patients: injectedDataset.patients || [],
        admins: injectedDataset.admins || [],
        doctors: injectedDataset.doctors || []
      };
    }

    const [patients, admins, doctors] = await Promise.all([
      Patient.find(
        {},
        'aadhar disease symptoms diagnosisConfirmed visitDate village community country coordinates district state hospital admin doctor consultations appointments createdAt updatedAt'
      ).lean(),
      Admin.find({}, 'hospital district state village community country coordinates name').lean(),
      Doctor.find({}, 'hospital district state admin name specialization').lean()
    ]);

    return { patients, admins, doctors };
  }

  /**
   * Build unified hospital directory and lookup maps
   */
  buildLookups(admins = [], doctors = [], patients = []) {
    const adminById = new Map();
    const doctorById = new Map();
    const hospitalDirectory = new Map();

    const registerHospital = (rawHospital, meta = {}) => {
      const name = cleanStr(rawHospital);
      if (!name) return;
      const key = name.toLowerCase();
      const existing = hospitalDirectory.get(key) || {
        key,
        hospital: name,
        district: '',
        state: '',
        country: 'India',
        village: '',
        community: '',
        coordinates: null,
        doctorCount: 0,
        adminCount: 0
      };

      if (!existing.district && cleanStr(meta.district)) existing.district = toTitleCase(meta.district);
      if (!existing.state && cleanStr(meta.state)) existing.state = toTitleCase(meta.state);
      if (cleanStr(meta.country)) existing.country = toTitleCase(meta.country);
      if (!existing.village && cleanStr(meta.village)) existing.village = toTitleCase(meta.village);
      if (!existing.community && cleanStr(meta.community)) existing.community = toTitleCase(meta.community);
      if (!existing.coordinates && hasValidCoordinates(meta.coordinates)) {
        existing.coordinates = { lat: meta.coordinates.lat, lng: meta.coordinates.lng };
      }
      if (meta.isAdmin) existing.adminCount += 1;
      if (meta.isDoctor) existing.doctorCount += 1;

      hospitalDirectory.set(key, existing);
    };

    admins.forEach((a) => {
      if (a._id) adminById.set(String(a._id), a);
      registerHospital(a.hospital, {
        district: a.district,
        state: a.state,
        country: a.country,
        village: a.village,
        community: a.community,
        coordinates: a.coordinates,
        isAdmin: true
      });
    });

    doctors.forEach((d) => {
      if (d._id) doctorById.set(String(d._id), d);
      const linkedAdmin = d.admin ? adminById.get(String(d.admin)) : null;
      registerHospital(d.hospital || linkedAdmin?.hospital, {
        district: d.district || linkedAdmin?.district,
        state: d.state || linkedAdmin?.state,
        country: linkedAdmin?.country || 'India',
        village: linkedAdmin?.village,
        community: linkedAdmin?.community,
        coordinates: linkedAdmin?.coordinates,
        isDoctor: true
      });
    });

    patients.forEach((p) => {
      registerHospital(p.hospital, {
        district: p.district,
        state: p.state,
        country: p.country
      });
    });

    return { adminById, doctorById, hospitalDirectory };
  }

  /**
   * Transform patient documents into standardized, deduplicated visit/encounter records
   * without ever exposing patient names, Aadhaar, phone numbers, or personal addresses.
   */
  async aggregateEncounters(filters = {}, injectedDataset = null) {
    const { patients, admins, doctors } = await this.loadRawRecords(injectedDataset);
    const { adminById, doctorById, hospitalDirectory } = this.buildLookups(admins, doctors, patients);

    const qualityStats = {
      totalPatientDocs: patients.length,
      missingGeographyCount: 0,
      missingVillageCount: 0,
      missingCoordinatesCount: 0,
      missingDateCount: 0,
      genericDiseaseCount: 0,
      duplicatePatientVisitMerges: 0,
      multiHospitalPatientsCount: 0
    };

    const rawEncounters = [];
    const patientHospitalsMap = new Map();

    const resolveLocation = (patient, doctorObj, adminObj) => {
      const hospName = cleanStr(
        doctorObj?.hospital || adminObj?.hospital || patient.hospital,
        'Unassigned Facility'
      );
      const hospMeta = hospitalDirectory.get(hospName.toLowerCase());

      const district = toTitleCase(
        cleanStr(
          doctorObj?.district || adminObj?.district || patient.district || hospMeta?.district,
          'Unknown District'
        )
      );
      const state = toTitleCase(
        cleanStr(
          doctorObj?.state || adminObj?.state || patient.state || hospMeta?.state,
          'Unknown State'
        )
      );
      const country = toTitleCase(
        cleanStr(patient.country || adminObj?.country || hospMeta?.country, 'India')
      );
      const village = toTitleCase(
        cleanStr(patient.village || patient.community || adminObj?.village || adminObj?.community || hospMeta?.village || hospMeta?.community, '')
      );
      const community = toTitleCase(
        cleanStr(patient.community || patient.village || adminObj?.community || hospMeta?.community, '')
      );
      const coordinates = hasValidCoordinates(patient.coordinates)
        ? patient.coordinates
        : hasValidCoordinates(adminObj?.coordinates)
        ? adminObj.coordinates
        : hospMeta?.coordinates || null;

      return { hospital: hospName, district, state, country, village, community, coordinates };
    };

    patients.forEach((p) => {
      // One-way SHA-256 pseudonymized key for deduplication (raw Aadhaar never stored/returned in analytics)
      const rawIdentity = p.aadhar ? `aadhar:${String(p.aadhar).trim()}` : `id:${String(p._id)}`;
      const patientKey = hashPatientKey(rawIdentity);
      const adminObj = p.admin ? adminById.get(String(p.admin)) : null;

      if (!p.district || !p.state) qualityStats.missingGeographyCount += 1;
      if (!p.village && !p.community && !adminObj?.village && !adminObj?.community) {
        qualityStats.missingVillageCount += 1;
      }

      const consultations = Array.isArray(p.consultations) ? p.consultations : [];
      const appointments = Array.isArray(p.appointments)
        ? p.appointments.filter((a) => a.status !== 'cancelled')
        : [];

      const patientVisits = [];

      const pushVisit = (visitDateRaw, rawDisease, rawSymptoms, diagnosisConfirmed, docRef, notes, rxList) => {
        const parsedDate = visitDateRaw ? new Date(visitDateRaw) : null;
        const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
        if (!validDate) qualityStats.missingDateCount += 1;
        const finalDate = validDate || (p.createdAt ? new Date(p.createdAt) : new Date());
        const dayKey = toDayKey(finalDate);

        const doctorObj = docRef ? doctorById.get(String(docRef)) : null;
        const loc = resolveLocation(p, doctorObj, adminObj);

        if (!hasValidCoordinates(loc.coordinates)) {
          qualityStats.missingCoordinatesCount += 1;
        }

        const normDisease = normalizeDiseaseLabel(rawDisease || p.disease, diagnosisConfirmed);
        if (normDisease.isGeneric) qualityStats.genericDiseaseCount += 1;

        const rxNotes = Array.isArray(rxList) ? rxList.map((r) => r.notes).filter(Boolean) : [];
        const symptoms = extractVisitSymptoms(
          rawSymptoms && rawSymptoms.length ? rawSymptoms : p.symptoms,
          rawDisease || p.disease,
          notes,
          rxNotes
        );
        const syndromes = classifySyndromes(symptoms);

        // Deduplicate same-patient, same-hospital, same-day, same-disease consultation+appointment
        const dupIdx = patientVisits.findIndex(
          (v) =>
            v.dayKey === dayKey &&
            v.hospital.toLowerCase() === loc.hospital.toLowerCase() &&
            v.canonicalDisease === normDisease.canonicalDisease
        );

        if (dupIdx !== -1) {
          qualityStats.duplicatePatientVisitMerges += 1;
          const existing = patientVisits[dupIdx];
          symptoms.forEach((s) => {
            if (!existing.symptoms.includes(s)) existing.symptoms.push(s);
          });
          syndromes.forEach((syn) => {
            if (!existing.syndromes.includes(syn)) existing.syndromes.push(syn);
          });
          existing.isConfirmedCategory = existing.isConfirmedCategory || normDisease.isConfirmedCategory;
          return;
        }

        if (!patientHospitalsMap.has(patientKey)) {
          patientHospitalsMap.set(patientKey, new Set());
        }
        patientHospitalsMap.get(patientKey).add(loc.hospital.toLowerCase());

        patientVisits.push({
          patientKey,
          date: finalDate,
          dayKey,
          hospital: loc.hospital,
          district: loc.district,
          state: loc.state,
          country: loc.country,
          village: loc.village,
          community: loc.community,
          coordinates: loc.coordinates,
          canonicalDisease: normDisease.canonicalDisease,
          rawDisease: normDisease.rawLabel,
          isConfirmedCategory: normDisease.isConfirmedCategory,
          isGeneric: normDisease.isGeneric,
          symptoms,
          syndromes
        });
      };

      // Extract consultations
      consultations.forEach((c) => {
        pushVisit(
          c.startDate || p.visitDate || p.createdAt,
          c.disease,
          c.symptoms,
          c.diagnosisConfirmed ?? p.diagnosisConfirmed,
          c.doctor || p.doctor,
          '',
          c.prescriptions
        );
      });

      // Extract appointments
      appointments.forEach((a) => {
        pushVisit(
          a.appointmentDate || a.createdAt || p.createdAt,
          a.disease,
          a.symptoms,
          a.diagnosisConfirmed ?? p.diagnosisConfirmed,
          a.doctor || p.doctor,
          a.notes,
          a.prescriptions
        );
      });

      // If no consultations/appointments OR root registration has an earlier distinct condition/hospital
      const rootDate = p.visitDate || p.createdAt;
      const rootDayKey = toDayKey(rootDate);
      const rootNorm = normalizeDiseaseLabel(p.disease, p.diagnosisConfirmed);
      const rootAlreadyCovered = patientVisits.some(
        (v) =>
          v.dayKey === rootDayKey ||
          (v.canonicalDisease === rootNorm.canonicalDisease &&
            Math.abs(v.date.getTime() - new Date(rootDate || Date.now()).getTime()) <= 2 * 86400000)
      );

      if (patientVisits.length === 0 || !rootAlreadyCovered) {
        pushVisit(
          rootDate,
          p.disease,
          p.symptoms,
          p.diagnosisConfirmed,
          p.doctor,
          '',
          []
        );
      }

      rawEncounters.push(...patientVisits);
    });

    patientHospitalsMap.forEach((hospSet) => {
      if (hospSet.size > 1) qualityStats.multiHospitalPatientsCount += 1;
    });

    // Apply geographical / organizational / date / search filters
    const filteredEncounters = this.applyFilters(rawEncounters, filters);

    // Compute distinct metrics on filtered dataset
    const uniquePatientSet = new Set();
    const episodeSet = new Set();
    const hospitalSet = new Set();
    const districtSet = new Set();
    const stateSet = new Set();
    const villageSet = new Set();

    filteredEncounters.forEach((e) => {
      uniquePatientSet.add(e.patientKey);
      hospitalSet.add(e.hospital);
      if (e.district && e.district !== 'Unknown District') districtSet.add(e.district);
      if (e.state && e.state !== 'Unknown State') stateSet.add(e.state);
      if (e.village) villageSet.add(e.village);

      if (e.isConfirmedCategory) {
        const episodeBucket = Math.floor(e.date.getTime() / (14 * 86400000));
        episodeSet.add(`${e.patientKey}|${e.canonicalDisease}|${episodeBucket}`);
      }
    });

    // Build filter options from all unfiltered encounters + hospital directory
    const filterOptions = this.extractFilterOptions(rawEncounters, hospitalDirectory);

    // Compute data quality summary for filtered encounters
    const dataQuality = this.evaluateDataQuality(filteredEncounters, qualityStats, hospitalDirectory);

    return {
      encounters: filteredEncounters,
      allEncountersCount: rawEncounters.length,
      hospitalDirectory: Array.from(hospitalDirectory.values()),
      filterOptions,
      summaryCounts: {
        uniquePatients: uniquePatientSet.size,
        totalVisits: filteredEncounters.length,
        confirmedEpisodes: episodeSet.size,
        connectedHospitalsTotal: hospitalDirectory.size,
        reportingHospitals: hospitalSet.size,
        districtsCount: districtSet.size,
        statesCount: stateSet.size,
        villagesCount: villageSet.size
      },
      dataQuality
    };
  }

  applyFilters(encounters, filters = {}) {
    const {
      level,
      country,
      state,
      district,
      hospital,
      village,
      disease,
      symptom,
      startDate,
      endDate,
      search
    } = filters;

    const startMs = startDate ? new Date(startDate).setHours(0, 0, 0, 0) : null;
    const endMs = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : null;
    const searchTerm = cleanStr(search).toLowerCase();

    return encounters.filter((e) => {
      if (country && country !== 'all' && e.country.toLowerCase() !== country.toLowerCase()) return false;
      if (state && state !== 'all' && e.state.toLowerCase() !== state.toLowerCase()) return false;
      if (district && district !== 'all' && e.district.toLowerCase() !== district.toLowerCase()) return false;
      if (hospital && hospital !== 'all' && e.hospital.toLowerCase() !== hospital.toLowerCase()) return false;
      if (village && village !== 'all') {
        const vTarget = village.toLowerCase();
        if ((e.village || '').toLowerCase() !== vTarget && (e.community || '').toLowerCase() !== vTarget) {
          return false;
        }
      }
      if (disease && disease !== 'all' && e.canonicalDisease.toLowerCase() !== disease.toLowerCase()) return false;
      if (symptom && symptom !== 'all') {
        const sLower = symptom.toLowerCase();
        if (!e.symptoms.some((sym) => sym.toLowerCase() === sLower)) return false;
      }
      if (startMs && e.date.getTime() < startMs) return false;
      if (endMs && e.date.getTime() > endMs) return false;
      if (searchTerm) {
        const haystack = [
          e.canonicalDisease,
          e.rawDisease,
          e.hospital,
          e.district,
          e.state,
          e.village,
          ...e.symptoms,
          ...e.syndromes
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(searchTerm)) return false;
      }
      if (level === 'village' && !e.village && !e.community) {
        // Keep encounters even when village isn't populated if no specific village filter is chosen,
        // unless caller explicitly wants village-only records via village filter
      }
      return true;
    });
  }

  extractFilterOptions(encounters, hospitalDirectory) {
    const countries = new Set(['India']);
    const states = new Set();
    const districts = new Set();
    const hospitals = new Set();
    const villages = new Set();
    const diseases = new Set();
    const symptoms = new Set();

    hospitalDirectory.forEach((h) => {
      if (h.country) countries.add(h.country);
      if (h.state && h.state !== 'Unknown State') states.add(h.state);
      if (h.district && h.district !== 'Unknown District') districts.add(h.district);
      if (h.hospital) hospitals.add(h.hospital);
      if (h.village) villages.add(h.village);
    });

    encounters.forEach((e) => {
      if (e.country) countries.add(e.country);
      if (e.state && e.state !== 'Unknown State') states.add(e.state);
      if (e.district && e.district !== 'Unknown District') districts.add(e.district);
      if (e.hospital) hospitals.add(e.hospital);
      if (e.village) villages.add(e.village);
      if (e.canonicalDisease) diseases.add(e.canonicalDisease);
      e.symptoms.forEach((s) => symptoms.add(s));
    });

    return {
      countries: Array.from(countries).sort(),
      states: Array.from(states).sort(),
      districts: Array.from(districts).sort(),
      hospitals: Array.from(hospitals).sort(),
      villages: Array.from(villages).sort(),
      diseases: Array.from(diseases).sort(),
      symptoms: Array.from(symptoms).sort()
    };
  }

  evaluateDataQuality(encounters, qualityStats, hospitalDirectory) {
    const warnings = [];
    const total = encounters.length;

    if (total === 0) {
      return {
        score: 40,
        indicator: 'low',
        warnings: ['No patient encounters match the selected scope or time window.'],
        details: qualityStats
      };
    }

    let score = 100;

    // Check historical span
    const timestamps = encounters.map((e) => e.date.getTime());
    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps);
    const spanDays = Math.max(1, Math.round((maxTs - minMsSafe(minTs)) / 86400000));

    if (spanDays < 14) {
      score -= 20;
      warnings.push(`Limited historical span (${spanDays} day(s)). At least 14-28 days recommended for stable baselines.`);
    }

    const missingVillageRatio = qualityStats.totalPatientDocs > 0
      ? qualityStats.missingVillageCount / qualityStats.totalPatientDocs
      : 0;
    if (missingVillageRatio > 0.5) {
      score -= 10;
      warnings.push('Village/community tags are missing on most records; using hospital & district administrative locations.');
    }

    const missingCoordRatio = total > 0 ? qualityStats.missingCoordinatesCount / total : 0;
    if (missingCoordRatio > 0.5) {
      score -= 10;
      warnings.push('Exact GPS coordinates are unavailable; spatial clusters are mapped by district/hospital administrative areas.');
    }

    if (qualityStats.genericDiseaseCount > 0) {
      const ratio = qualityStats.genericDiseaseCount / total;
      if (ratio > 0.25) {
        score -= 15;
        warnings.push(`${Math.round(ratio * 100)}% of encounters carry generic/unconfirmed labels (e.g., General Checkup).`);
      }
    }

    // Check reporting cadence / potential reporting delays across hospitals
    const now = maxTs;
    const silentHospitals = [];
    hospitalDirectory.forEach((h) => {
      const hospVisits = encounters.filter((e) => e.hospital.toLowerCase() === h.key);
      if (hospVisits.length >= 3) {
        const latestHospTs = Math.max(...hospVisits.map((v) => v.date.getTime()));
        const daysSinceLast = (now - latestHospTs) / 86400000;
        if (daysSinceLast > 5) {
          silentHospitals.push(h.hospital);
        }
      }
    });

    if (silentHospitals.length > 0) {
      score -= 10;
      warnings.push(
        `Possible reporting delay detected: ${silentHospitals.length} hospital(s) (${silentHospitals.slice(0, 3).join(', ')}) have no submissions in the last 5 days.`
      );
    }

    if (qualityStats.duplicatePatientVisitMerges > 0) {
      warnings.push(
        `Deduplicated ${qualityStats.duplicatePatientVisitMerges} overlapping appointment/consultation visit record(s) and tracked ${qualityStats.multiHospitalPatientsCount} cross-hospital patient(s) separately.`
      );
    }

    const clamped = Math.max(15, Math.min(100, score));
    const indicator = clamped >= 75 ? 'high' : clamped >= 50 ? 'medium' : 'low';

    return {
      score: clamped,
      indicator,
      spanDays,
      silentHospitals,
      warnings,
      details: qualityStats
    };
  }
}

const minMsSafe = (ts) => (Number.isFinite(ts) ? ts : Date.now());

module.exports = new CentralAggregationService();
module.exports.CentralAggregationService = CentralAggregationService;
module.exports.normalizeDiseaseLabel = normalizeDiseaseLabel;
module.exports.extractSymptomsFromText = extractSymptomsFromText;
module.exports.toDayKey = toDayKey;

const os = require('os');
const { Patient, AnalysisRun, TrendAlert } = require('../models');
const centralAggregationService = require('./centralAggregationService');
const diseaseTrendService = require('./diseaseTrendService');
const symptomTrendService = require('./symptomTrendService');
const crossHospitalAnalysisService = require('./crossHospitalAnalysisService');
const communityDetectionService = require('./communityDetectionService');
const earlyWarningService = require('./earlyWarningService');

const JOB_KEY = 'central-disease-trend-analyzer';
const INSTANCE_ID = `${os.hostname()}-${process.pid}-${Math.random().toString(36).slice(2, 6)}`;
const LOCK_TTL_MS = 4 * 60 * 1000; // 4-minute distributed lease lock

class ScheduledAnalysisJob {
  constructor() {
    this.timer = null;
    this.isRunningLocal = false;
  }

  getIntervalMs() {
    const envMinutes = Number(process.env.TREND_ANALYSIS_INTERVAL_MINUTES);
    const minutes = Number.isFinite(envMinutes) && envMinutes >= 1 ? envMinutes : 15;
    return minutes * 60 * 1000;
  }

  async ensureJobDoc() {
    await AnalysisRun.updateOne(
      { jobKey: JOB_KEY },
      {
        $setOnInsert: {
          jobKey: JOB_KEY,
          status: 'idle',
          history: []
        }
      },
      { upsert: true }
    );
  }

  /**
   * Acquire distributed MongoDB lease lock so multiple backend instances do not duplicate runs.
   */
  async acquireLock(triggerType, triggeredBy = null) {
    await this.ensureJobDoc();
    const now = new Date();
    const lockUntil = new Date(now.getTime() + LOCK_TTL_MS);

    const acquired = await AnalysisRun.findOneAndUpdate(
      {
        jobKey: JOB_KEY,
        $or: [{ lockExpiresAt: null }, { lockExpiresAt: { $lte: now } }]
      },
      {
        $set: {
          lockOwner: INSTANCE_ID,
          lockExpiresAt: lockUntil,
          status: 'running',
          triggerType,
          triggeredBy,
          lastRunStartedAt: now
        }
      },
      { new: true }
    );

    return acquired;
  }

  async releaseLock(updateFields = {}) {
    await AnalysisRun.updateOne(
      { jobKey: JOB_KEY, lockOwner: INSTANCE_ID },
      {
        $set: {
          lockOwner: null,
          lockExpiresAt: null,
          ...updateFields
        }
      }
    );
  }

  /**
   * Execute central cross-hospital analysis (incremental check unless force === true).
   */
  async runAnalysis({ triggerType = 'scheduled', triggeredBy = null, force = false } = {}) {
    if (this.isRunningLocal) {
      return { skipped: true, reason: 'Analysis already running in this instance.' };
    }

    this.isRunningLocal = true;
    const startedAt = new Date();
    let jobDoc = null;

    try {
      jobDoc = await this.acquireLock(triggerType, triggeredBy);
      if (!jobDoc) {
        return {
          skipped: true,
          reason: 'Another backend instance currently holds the central analysis lock.'
        };
      }

      const lastWatermark = jobDoc.lastProcessedRecordAt;

      // Incremental check: skip full DB scan if no patient records were created/updated since last run
      let newRecordsDetected = 0;
      if (!force && lastWatermark) {
        newRecordsDetected = await Patient.countDocuments({
          $or: [{ updatedAt: { $gt: lastWatermark } }, { createdAt: { $gt: lastWatermark } }]
        });

        if (newRecordsDetected === 0) {
          const completedAt = new Date();
          const activeAlertsTotal = await TrendAlert.countDocuments({ isActive: true });
          const summary = {
            recordsScanned: 0,
            newRecordsDetected: 0,
            hospitalsAnalyzed: jobDoc.summary?.hospitalsAnalyzed || 0,
            alertsCreated: 0,
            alertsUpdated: 0,
            activeAlertsTotal,
            skippedNoNewData: true
          };

          await this.releaseLock({
            status: 'completed',
            lastRunCompletedAt: completedAt,
            lastDurationMs: completedAt.getTime() - startedAt.getTime(),
            summary
          });

          return { skipped: true, skippedNoNewData: true, summary };
        }
      } else {
        newRecordsDetected = await Patient.countDocuments({});
      }

      // Run full central pipeline across all connected hospitals
      const aggregationResult = await centralAggregationService.aggregateEncounters({});
      const diseaseAnalysis = diseaseTrendService.analyzeDiseases(aggregationResult);
      const symptomAnalysis = symptomTrendService.analyzeSymptoms(aggregationResult);
      const crossHospitalAnalysis = crossHospitalAnalysisService.analyzeHospitals(aggregationResult);
      const communityAnalysis = communityDetectionService.analyzeCommunities(aggregationResult);

      const candidates = earlyWarningService.evaluateCandidateSignals({
        diseaseAnalysis,
        symptomAnalysis,
        crossHospitalAnalysis,
        communityAnalysis,
        dataQuality: aggregationResult.dataQuality
      });

      const syncStats = await earlyWarningService.syncAlertsToDatabase(candidates);

      // Compute latest processed timestamp watermark from Patient collection
      const latestPatient = await Patient.findOne({}, 'updatedAt createdAt')
        .sort({ updatedAt: -1 })
        .lean();
      const watermark = latestPatient?.updatedAt || latestPatient?.createdAt || startedAt;

      const completedAt = new Date();
      const summary = {
        recordsScanned: aggregationResult.allEncountersCount,
        newRecordsDetected,
        hospitalsAnalyzed: aggregationResult.summaryCounts.connectedHospitalsTotal,
        alertsCreated: syncStats.created,
        alertsUpdated: syncStats.updated,
        activeAlertsTotal: syncStats.activeTotal,
        skippedNoNewData: false
      };

      const historyItem = {
        startedAt,
        completedAt,
        status: 'completed',
        triggerType,
        recordsScanned: summary.recordsScanned,
        newRecordsDetected,
        alertsCreated: syncStats.created,
        alertsUpdated: syncStats.updated,
        skippedNoNewData: false,
        error: null
      };

      await AnalysisRun.updateOne(
        { jobKey: JOB_KEY, lockOwner: INSTANCE_ID },
        {
          $set: {
            lockOwner: null,
            lockExpiresAt: null,
            status: 'completed',
            lastRunCompletedAt: completedAt,
            lastSuccessfulAt: completedAt,
            lastProcessedRecordAt: watermark,
            lastDurationMs: completedAt.getTime() - startedAt.getTime(),
            summary,
            lastError: { message: null, occurredAt: null }
          },
          $push: {
            history: {
              $each: [historyItem],
              $slice: -20
            }
          }
        }
      );

      return {
        skipped: false,
        summary,
        completedAt
      };
    } catch (error) {
      console.error('[SwasthyaSankalp] Central trend analysis job failed:', error);
      const completedAt = new Date();
      if (jobDoc) {
        await AnalysisRun.updateOne(
          { jobKey: JOB_KEY, lockOwner: INSTANCE_ID },
          {
            $set: {
              lockOwner: null,
              lockExpiresAt: null,
              status: 'failed',
              lastRunCompletedAt: completedAt,
              lastDurationMs: completedAt.getTime() - startedAt.getTime(),
              lastError: {
                message: error.message || 'Unknown analysis error',
                occurredAt: completedAt
              }
            },
            $push: {
              history: {
                $each: [
                  {
                    startedAt,
                    completedAt,
                    status: 'failed',
                    triggerType,
                    error: error.message || 'Unknown error'
                  }
                ],
                $slice: -20
              }
            }
          }
        ).catch(() => {});
      }
      throw error;
    } finally {
      this.isRunningLocal = false;
    }
  }

  startScheduler() {
    if (this.timer) return;
    const intervalMs = this.getIntervalMs();

    // Run non-blocking initial check 5 seconds after server startup
    setTimeout(() => {
      this.runAnalysis({ triggerType: 'startup', force: false }).catch((err) => {
        console.error('[SwasthyaSankalp] Startup trend analysis error:', err.message);
      });
    }, 5000).unref();

    this.timer = setInterval(() => {
      this.runAnalysis({ triggerType: 'scheduled', force: false }).catch((err) => {
        console.error('[SwasthyaSankalp] Scheduled trend analysis error:', err.message);
      });
    }, intervalMs);

    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }

    console.log(
      `[SwasthyaSankalp] Central Disease Trend Scheduler started (interval: ${Math.round(
        intervalMs / 60000
      )} min, instance: ${INSTANCE_ID})`
    );
  }

  stopScheduler() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async getStatus() {
    const doc = await AnalysisRun.findOne({ jobKey: JOB_KEY }).lean();
    const intervalMinutes = Math.round(this.getIntervalMs() / 60000);
    return {
      jobKey: JOB_KEY,
      schedulerActive: Boolean(this.timer),
      intervalMinutes,
      status: doc?.status || 'idle',
      lastRunStartedAt: doc?.lastRunStartedAt || null,
      lastRunCompletedAt: doc?.lastRunCompletedAt || null,
      lastSuccessfulAt: doc?.lastSuccessfulAt || null,
      lastProcessedRecordAt: doc?.lastProcessedRecordAt || null,
      lastDurationMs: doc?.lastDurationMs || 0,
      summary: doc?.summary || null,
      lastError: doc?.lastError || null,
      recentRuns: (doc?.history || []).slice(-5).reverse()
    };
  }
}

module.exports = new ScheduledAnalysisJob();
module.exports.ScheduledAnalysisJob = ScheduledAnalysisJob;

export const TRACEMIND_QUEUES = {
  GPS_PROCESSING: 'gps-processing',
  ROUTE_CALCULATION: 'route-calculation',
  VISIT_VERIFICATION: 'visit-verification',
  REPORT_GENERATION: 'report-generation',
  NOTIFICATION_DELIVERY: 'notification-delivery',
  AI_ANALYSIS: 'ai-analysis',
  BRIEFING_GENERATION: 'briefing-generation',
  ANOMALY_DETECTION: 'anomaly-detection',
  RECOMMENDATION_GENERATION: 'recommendation-generation',
} as const;

export const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: 'exponential' as const,
    delay: 2000,
  },
  removeOnComplete: {
    count: 500,
    age: 24 * 3600,
  },
  removeOnFail: {
    count: 1000,
  },
};

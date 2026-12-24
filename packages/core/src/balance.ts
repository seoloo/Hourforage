/**
 * Game balance numbers.
 *
 * The server (supabase/migrations) is the source of truth and is what actually
 * changes XP/HP. These values mirror it so clients can show previews
 * ("finish today and get +360 XP"). Any change here MUST be made in the SQL
 * function `app_private.balance()` in the same commit.
 */
export const BALANCE = {
  studyBlockMinutes: 30,
  /** daily targets are entered in steps of this many minutes */
  targetStepMinutes: 10,
  minTargetMinutes: 10,
  maxTargetMinutes: 720,

  // reward on a successful day
  baseXpPerBlock: 100,
  tierBonusPerExtraBlock: 0.1,
  streakBonusPerDay: 0.02,
  streakBonusCap: 0.3,
  overtimeXpPerBlock: 50,
  /** a whole 24-hour day: in practice no cap */
  overtimeBlockCap: 48,
  /** a successful day heals this share of max HP, rounded up (see successHpRegen) */
  successHpRegenPercent: 10,

  // focus combo (B): k-th clean 30-minute block in a row pays step * min(k-1, cap)
  comboXpPerStep: 10,
  comboStepCap: 5,

  // D-Day boss (A)
  bossMinHours: 10,
  bossMaxHours: 2000,
  bossMinDays: 7,
  bossRewardBaseXp: 300,
  bossRewardXpPerHour: 10,
  bossRewardXpCap: 3000,
  // open boss (no exam date): half the reward, rare-or-better collectible
  openBossRewardBaseXp: 150,
  openBossRewardXpPerHour: 5,
  openBossRewardXpCap: 1500,
  bossRageDays: 7,

  // penalty on a failed day
  failBaseDamage: 10,
  // a failed day still pays this % of the commitment XP for the goals kept (their share)
  partialXpPercent: 50,
  failDamagePerMissedBlock: 15,
  /** a failed day never costs more than this share of max HP, rounded up */
  failDamageCapPercent: 30,

  // distraction (other apps)
  distractionDamagePerMinuteInSession: 2,
  distractionDamagePerMinuteBeforeQuota: 1,
  distractionDamageCapPerEvent: 60,

  // digital detox: a goal-free pledge, no XP; distractions inside it cost HP
  detoxStepMinutes: 30,
  detoxMaxMinutes: 1440,
  detoxDamagePerMinute: 2,

  // reading mode: goal-free, no risk; each full block read pays XP right away
  readingBlockMinutes: 10,
  readingXpPerBlock: 15,
  readingDailyBlockCap: 18,

  // exercise goals, stored as minute-equivalents: daily steps (or a home workout)
  // and weekly running distance
  stepsPerMinute: 100,
  /** highest step count one report may carry */
  maxStepReport: 150000,
  /** 100 m = 1 minute, so 1 km = 10 minutes */
  runMetersPerMinute: 100,
  maxRunReportMeters: 300000,

  // quitting food delivery: each opening of a delivery app/site, each clean settled day
  deliveryOpenDamage: 30,
  deliveryFreeDayXp: 20,

  // abilities (지력·무력·통솔·정치·매력): 100 points = 1 level, settled once a day
  abilityPointsPerLevel: 100,
  abilityIntPerHour: 5,
  abilityBossDefeated: 10,
  abilityStepsGoal: 10,
  abilityRunPerKm: 2,
  abilityDaySuccessLead: 5,
  abilityCleanSession: 2,
  abilityCleanSessionMinMinutes: 25,
  abilityCleanSessionCap: 5,
  abilityStreakWeek: 10,
  abilityPolEach: 5,
  abilityPerfectDay: 15,
  abilityWeightLogged: 3,
  abilityBmi: 5,
  abilityDecay: 5,
  abilityDecayAfterDays: 3,
  abilityBonusLevelCap: 10,
  abilityIntXpPercentPerLevel: 1,
  abilityStrBossPercentPerLevel: 2,
  abilityLeadHpPerLevel: 5,
  bmiNormalMin: 18.5,
  bmiNormalMax: 23,

  // study videos: YouTube titles matching the player's keywords (PC only)
  studyVideoDailyCapMinutes: 120,
  studyKeywordMax: 30,

  // anti-tamper
  heartbeatIntervalSeconds: 60,
  heartbeatMaxGapSeconds: 180,
  /** 0: a lost signal (locked screen, other app) is only not credited; distraction apps are charged on their own. */
  signalLostDamagePerMinute: 0,
  signalLostDamageCap: 30,
  agentMissingAfterSeconds: 300,
  agentMissingDamage: 20,
  staleSessionAfterSeconds: 600,

  // character
  baseMaxHp: 100,
  maxHpPerLevel: 5,
  levelCurveBase: 100,
  levelCurveExponent: 1.5,
  maxLevel: 999,
  deathXpLossRatio: 0.2,
  reviveHpRatio: 0.5,
  /**
   * Sum of all heroes' levels at which the n-th hero can be unlocked (the
   * first is picked freely). Mirrors app_private.hero_unlock_levels().
   */
  heroUnlockTotalLevels: [0, 5, 10, 15, 20, 30, 40, 50, 65, 80],

  defaultDayResetHour: 4,
} as const;

export type Balance = typeof BALANCE;

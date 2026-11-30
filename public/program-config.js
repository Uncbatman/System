/* Edit this file to tune the program without changing quest or rendering logic. */
window.DAILY_QUEST_CONFIG = {
  // Campaign day 1. Day 1 is the first day of the 90-day cycle.
  startDate: '2026-12-01',
  durationDays: 90,
  restWeekdays: [6],
  strengthWeekdays: [0, 1, 2, 3, 4, 5],
  mindReadingPagesPerDay: 15,
  mindAnswersPerDay: 5,
  system: {
    playerName: 'Adam',
    // Every missed day (a past non-rest day without all of its quests) costs this many pushups.
    pushupPenalty: 30,
    introDurationMs: 2000,
    levelMomentMs: 4200,
    rankMomentMs: 6500,
    soundDefault: false,
    statPoints: {
      // Mind Gym XP converts to Intellect points at this rate. Derived on every score,
      // never written as its own event, so sync and restore cannot pay it twice.
      mindXpPerIntellectPoint: 5,
      strengthWorkout: 10,
      bonusWorkout: 10,
      gateClear: 5,
      chapterCleared: 20,
      fieldTest: 40,
      bookFinished: 10,
      barBandPoints: 100,
    },
    momentum: { maxSteps: 7, xpByStep: [0, 2, 4, 6, 8, 10, 12, 15] },
    workout: { weekLengthDays: 7, weekStartDay: 0, maxDaysExcludingSaturday: 6 },
    rankTrials: [
      {
        id: 'E-D', from: 'E', to: 'D', title: 'Break the silence', targetDays: 14,
        goals: { fullWorkoutWeeks: 2, chaptersCleared: 2, fieldTests: 2 },
      },
      {
        id: 'D-C', from: 'D', to: 'C', title: 'First blood', targetDays: 21,
        goals: { fullWorkoutWeeks: 3, chaptersCleared: 5, fieldTests: 5, booksFinished: 1 },
      },
      {
        id: 'C-B', from: 'C', to: 'B', title: 'Unbreakable', targetDays: 28,
        goals: { fullWorkoutWeeks: 4, chaptersCleared: 10, fieldTests: 10, booksFinished: 2, unbrokenQuestDays: 7 },
      },
    ],
    adaptation: {
      fastEffortFactor: 1.25,
      fastWindowFactor: 0.75,
      fastBonusXp: 100,
      slowWorkoutsPerWeek: 3,
    },
    lighterWeek: {
      durationDays: 7,
      strengthSessions: 3,
      readingIdeas: 1,
      consecutiveTrialCooldown: 1,
    },
    gates: {
      staleDays: 5,
      durationMinutes: 60,
      repeatCooldownDays: 7,
      clearBonusXp: 100,
      challenges: {
        strength: { kind: 'workout', sessions: 1, reps: 25 },
        intellect: { kind: 'mindgym', questions: 5 },
      },
    },
    reportWeekday: 6,
    levelUp: { soundHz: 660, soundMs: 120, vibrationMs: [35, 30, 80] },
  },
};

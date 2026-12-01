import { db } from './db.mjs';

export const ACHIEVEMENT_DEFS = [
  { code: 'first_blood', metric: 'total_answered', target: 1, title: '初露锋芒', description: '完成第 1 道行测真题作答', icon: 'zap' },
  { code: 'combo_5', metric: 'max_combo', target: 5, title: '手感火热', description: '达成 5 连击（Combo x5）', icon: 'flame' },
  { code: 'combo_10', metric: 'max_combo', target: 10, title: '势不可挡', description: '达成 10 连击（Combo x10）', icon: 'sparkles' },
  { code: 'combo_20', metric: 'max_combo', target: 20, title: '超神状态', description: '达成 20 连击（Combo x20）', icon: 'crown' },
  { code: 'answered_50', metric: 'total_answered', target: 50, title: '百炼成钢', description: '累计刷题达到 50 道', icon: 'target' },
  { code: 'answered_200', metric: 'total_answered', target: 200, title: '题海领航', description: '累计刷题达到 200 道', icon: 'award' },
  { code: 'mock_finish', metric: 'mock_exams_completed', target: 1, title: '考场老兵', description: '完成 1 次全真模拟考试', icon: 'shield' },
  { code: 'gamepad_hero', title: '主机考公人', description: '使用 Xbox 手柄完成一次作答', icon: 'gamepad' },
  { code: 'ai_scholar', title: 'AI 深度学习者', description: '使用 AI 深度解析拆解题目', icon: 'bot' },
  { code: 'wrong_master', title: '错题克星', description: '在智能错题本中掌握 1 道错题', icon: 'check-circle' },
  { code: 'streak_3', title: '三日精进', description: '连续打卡刷题 3 天', icon: 'flame' },
  { code: 'streak_7', title: '坚持不懈', description: '连续打卡刷题 7 天', icon: 'crown' },
  { code: 'daily_goal_done', title: '日行千里', description: '完成今日刷题目标', icon: 'target' },
  { code: 'module_perfect_10', title: '百发百中', description: '单次 10 题及以上专项全对', icon: 'sparkles' },
  { code: 'custom_import', title: '自建题库', description: '导入自定义试卷或题目', icon: 'award' },
  { code: 'answered_10', metric: 'total_answered', target: 10, title: '十题热身', description: '累计作答 10 题', icon: 'award' },
  { code: 'answered_500', metric: 'total_answered', target: 500, title: '五百题征程', description: '累计作答 500 题', icon: 'award' },
  { code: 'answered_1000', metric: 'total_answered', target: 1000, title: '千题里程碑', description: '累计作答 1,000 题', icon: 'award' },
  { code: 'correct_25', metric: 'total_correct', target: 25, title: '渐入佳境', description: '累计答对 25 题', icon: 'award' },
  { code: 'correct_100', metric: 'total_correct', target: 100, title: '百题通关', description: '累计答对 100 题', icon: 'award' },
  { code: 'correct_500', metric: 'total_correct', target: 500, title: '熟能生巧', description: '累计答对 500 题', icon: 'award' },
  { code: 'mock_5', metric: 'mock_exams_completed', target: 5, title: '五次赴考', description: '累计完成 5 场模考', icon: 'award' },
];

export const RANKS = [
  { minXp: 0, title: '青铜考生', level: 1, color: '#94a3b8' },
  { minXp: 150, title: '白银学徒', level: 2, color: '#cbd5e1' },
  { minXp: 450, title: '黄金刷手', level: 3, color: '#facc15' },
  { minXp: 1000, title: '铂金智囊', level: 4, color: '#38bdf8' },
  { minXp: 2000, title: '钻石强将', level: 5, color: '#a78bfa' },
  { minXp: 4000, title: '大师准上岸', level: 6, color: '#f472b6' },
  { minXp: 8000, title: '传奇上岸神', level: 7, color: '#10b981' },
  { minXp: 12000, title: '行测名师', level: 8, color: '#2dd4bf' },
  { minXp: 18000, title: '行测宗师', level: 9, color: '#fb923c' },
  { minXp: 26000, title: '行测巅峰', level: 10, color: '#fbbf24' },
];

export function initAchievements() {
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO achievements (code, title, description, icon, unlocked_at)
    VALUES (?, ?, ?, ?, NULL)
  `);
  for (const a of ACHIEVEMENT_DEFS) {
    stmt.run(a.code, a.title, a.description, a.icon);
  }
}

const milestones = ACHIEVEMENT_DEFS.filter(a => a.metric);
export function syncMilestones() {
  const profile = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();
  return milestones.filter(a => profile[a.metric] >= a.target)
    .map(a => unlockAchievement(a.code)).filter(Boolean);
}

initAchievements();
syncMilestones();

export function getRankInfo(xp) {
  let current = RANKS[0];
  let next = RANKS[1];
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].minXp) {
      current = RANKS[i];
      next = RANKS[i + 1] || null;
    }
  }
  const progress = next
    ? Math.min(99, Math.floor(((xp - current.minXp) / (next.minXp - current.minXp)) * 100))
    : 100;
  return { ...current, xp, nextRank: next, progress };
}

export function unlockAchievement(code) {
  const row = db.prepare('SELECT * FROM achievements WHERE code = ?').get(code);
  if (!row || row.unlocked_at) return null;
  db.prepare("UPDATE achievements SET unlocked_at = datetime('now') WHERE code = ?").run(code);
  return db.prepare('SELECT * FROM achievements WHERE code = ?').get(code);
}

export function getDailyProgress() {
  const todayRow = db.prepare(`
    SELECT COUNT(*) AS cnt, COALESCE(SUM(is_correct), 0) AS correct
    FROM attempts
    WHERE date(created_at, 'localtime') = date('now', 'localtime')
  `).get();

  const goalRow = db.prepare("SELECT value FROM settings WHERE key = 'daily_goal'").get();
  const dailyGoal = Math.max(1, parseInt(goalRow?.value || '30', 10) || 30);
  const todayAnswered = todayRow?.cnt || 0;
  const todayCorrect = todayRow?.correct || 0;

  const days = db.prepare(`
    SELECT DISTINCT date(created_at, 'localtime') AS day
    FROM attempts
    ORDER BY day DESC
  `).all().map((r) => r.day);

  const todayStr = db.prepare("SELECT date('now', 'localtime') AS d").get().d;
  const yesterdayStr = db.prepare("SELECT date('now', 'localtime', '-1 day') AS d").get().d;

  let streakDays = 0;
  if (days.length > 0 && (days[0] === todayStr || days[0] === yesterdayStr)) {
    let expected = days[0];
    for (const d of days) {
      if (d === expected) {
        streakDays += 1;
        const prev = db.prepare("SELECT date(?, '-1 day') AS d").get(expected);
        expected = prev.d;
      } else {
        break;
      }
    }
  }

  return {
    todayAnswered,
    todayCorrect,
    dailyGoal,
    goalCompleted: todayAnswered >= dailyGoal,
    streakDays,
  };
}

export function getProfileWithAchievements() {
  const profile = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();
  const achievements = db.prepare('SELECT * FROM achievements').all();
  return {
    ...profile,
    rank: getRankInfo(profile.xp),
    achievements: achievements.map(a => {
      const rule = milestones.find(rule => rule.code === a.code);
      return rule ? { ...a, target: rule.target, current: Math.min(profile[rule.metric], rule.target) } : a;
    }),
  };
}

export function applyAnswerGamification({ isCorrect, inputSource = 'keyboard' }) {
  const profile = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();
  const newCombo = isCorrect ? profile.current_combo + 1 : 0;
  const maxCombo = Math.max(profile.max_combo, newCombo);
  const totalAnswered = profile.total_answered + 1;
  const totalCorrect = profile.total_correct + (isCorrect ? 1 : 0);

  // XP: +15 base for correct + combo bonus (up to +25), +5 participation for wrong
  const comboBonus = isCorrect ? Math.min(25, Math.max(0, (newCombo - 1) * 3)) : 0;
  const xpGain = isCorrect ? 15 + comboBonus : 5;
  const newXp = profile.xp + xpGain;

  db.prepare(`
    UPDATE user_profile
    SET xp = ?, current_combo = ?, max_combo = ?, total_answered = ?, total_correct = ?
    WHERE id = 1
  `).run(newXp, newCombo, maxCombo, totalAnswered, totalCorrect);

  const newlyUnlocked = syncMilestones();
  const check = (cond, code) => {
    if (cond) {
      const a = unlockAchievement(code);
      if (a) newlyUnlocked.push(a);
    }
  };

  check(inputSource === 'gamepad', 'gamepad_hero');

  const daily = getDailyProgress();
  check(daily.goalCompleted, 'daily_goal_done');
  check(daily.streakDays >= 3, 'streak_3');
  check(daily.streakDays >= 7, 'streak_7');

  return {
    xpGain,
    combo: newCombo,
    maxCombo,
    xp: newXp,
    rank: getRankInfo(newXp),
    newlyUnlocked,
  };
}

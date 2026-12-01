export type InputDevice = 'gamepad' | 'keyboard';
export type GamepadMode = 'focus' | 'direct';
export type FontScale = 'normal' | 'couch';
export type ThemeMode = 'light' | 'dark';
export type PageRoute = 'home' | 'setup' | 'arena' | 'wrongbook' | 'stats' | 'settings';
export type ControllerBrand = 'auto' | 'xbox' | 'playstation' | 'switch';
export type ResolvedControllerBrand = 'xbox' | 'playstation' | 'switch';
export type BigPictureTab = 'home' | 'library' | 'mock' | 'wrongbook' | 'stats';

export interface QuestionItem {
  id: number;
  qid: string;
  paper_id: number;
  module: string;
  sub_type: string;
  material_id: number | null;
  order_in_module: number;
  stem_html: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  answer: 'A' | 'B' | 'C' | 'D';
  official_explanation_html: string;
  paper_title: string;
  paper_region: string;
  paper_year: number;
  material_html: string | null;
  is_bookmarked?: number;
  wrong_count?: number;
  ease_factor?: number;
  interval_days?: number;
  repetitions?: number;
  next_review_at?: string;
  note?: string;
  error_tags?: string;
}

export interface PaperMeta {
  id: number;
  title: string;
  region: string;
  year: number;
  question_count: number;
}

export interface SubTypeMeta {
  module: string;
  sub_type: string;
  count: number;
}

export interface AchievementItem {
  current?: number;
  target?: number;
  code: string;
  title: string;
  description: string;
  icon: string;
  unlocked_at: string | null;
}

export interface RankInfo {
  minXp: number;
  title: string;
  level: number;
  color: string;
  xp: number;
  nextRank: { minXp: number; title: string; level: number } | null;
  progress: number;
}

export interface UserProfile {
  id: number;
  xp: number;
  current_combo: number;
  max_combo: number;
  total_answered: number;
  total_correct: number;
  mock_exams_completed: number;
  rank: RankInfo;
  achievements: AchievementItem[];
}

export interface DailyProgress {
  todayAnswered: number;
  todayCorrect: number;
  dailyGoal: number;
  goalCompleted: boolean;
  streakDays: number;
}

export interface MockModuleBreakdown {
  module: string;
  total: number;
  correct: number;
  accuracy: number;
  avgSeconds: number;
}

export interface MockExamRecord {
  id: number;
  paper_id: number | null;
  paper_title: string;
  total_questions: number;
  answered_count: number;
  correct_count: number;
  score: number;
  duration_seconds: number;
  moduleBreakdown: MockModuleBreakdown[];
  created_at: string;
}

export interface AIDiagnosisRecord {
  id: number;
  report_md: string;
  model: string;
  created_at: string;
}

export interface AppSettings {
  ai_base_url: string;
  ai_api_key: string;
  ai_api_key_masked?: string;
  has_api_key?: boolean;
  ai_model: string;
  ai_vision_enabled?: string;
  gamepad_mode: GamepadMode;
  gamepad_rumble: string;
  sound_enabled: string;
  font_scale: FontScale;
  daily_goal?: string;
  question_time_warn_sec?: string;
}

export interface ArenaConfig {
  mode: 'practice' | 'mock' | 'review';
  title: string;
  paperId?: number | null;
  questions: QuestionItem[];
  timeLimitSeconds?: number;
  reviewAnswers?: Record<number, { selected: string; isCorrect: boolean }>;
  reviewFinished?: boolean;
}

export interface SavedArenaSession {
  config: ArenaConfig;
  idx: number;
  answers: Record<number, ArenaAnswer>;
  durations?: Record<number, number>;
  secondsLeft: number;
  savedAt: string;
}

export interface ArenaAnswer {
  selected: string;
  isCorrect?: boolean;
  xpGain?: number;
  promotion?: RankInfo;
}

export interface GamepadPageActions {
  onUp?: () => void;
  onDown?: () => void;
  onLeft?: () => void;
  onRight?: () => void;
  onA?: () => void;
  onB?: () => void;
  onX?: () => void;
  onY?: () => void;
  onLB?: () => void;
  onRB?: () => void;
  onLT?: () => void;
  onRT?: () => void;
  onStart?: () => void;
  onScroll?: (dy: number) => void;
}

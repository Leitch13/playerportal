// Names of the Academy Awards types (academy_awards.award_type), shared by the
// Awards page and the player profile.
const LABELS: Record<string, string> = {
  player_of_term: 'Player of the Term',
  most_improved: 'Most Improved',
  best_attendance: 'Best Attendance',
  coaches_award: "Coach's Award",
  golden_boot: 'Golden Boot',
  team_player: 'Team Player',
  rising_star: 'Rising Star',
  custom: 'Special Award',
}

export function getAwardLabel(type: string, customTitle?: string | null): string {
  if (type === 'custom' && customTitle) return customTitle
  return LABELS[type] || type
}

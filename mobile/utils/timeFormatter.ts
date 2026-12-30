// mobile/utils/timeFormatter.ts — Format timestamps as "X days ago", "X weeks ago", etc.

export function formatNotificationTime(timestamp: any): string {
  if (!timestamp) return 'Just now';

  const ms = timestamp.toMillis ? timestamp.toMillis() : (typeof timestamp === 'number' ? timestamp : Date.now());
  const diffMs = Date.now() - ms;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  const diffWeeks = Math.floor(diffDays / 7);
  const diffMonths = Math.floor(diffDays / 30);
  const diffYears = Math.floor(diffDays / 365);

  if (diffSec < 60) return 'Just now';
  if (diffMin < 60) return `${diffMin}m${diffMin === 1 ? '' : ''} ago`;
  if (diffHours < 24) return `${diffHours}h${diffHours === 1 ? '' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
  if (diffWeeks < 4) return `${diffWeeks} week${diffWeeks === 1 ? '' : 's'} ago`;
  if (diffMonths < 12) return `${diffMonths} month${diffMonths === 1 ? '' : 's'} ago`;
  return `${diffYears} year${diffYears === 1 ? '' : 's'} ago`;
}

// Check if user was inactive for longer than specified minutes
export function isLongAbsence(lastActivityMs: number, minutesThreshold: number = 1440): boolean {
  const now = Date.now();
  const diffMinutes = (now - lastActivityMs) / 60000;
  return diffMinutes > minutesThreshold;
}

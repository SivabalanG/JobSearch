import type {
  ApplicationPriority,
  MatchCategory,
  VerificationStatus,
} from '../types';

export function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCategoryTextStyle(category: MatchCategory): string {
  switch (category) {
    case 'Excellent':
      return 'text-emerald-400';
    case 'Strong':
      return 'text-blue-400';
    case 'Good':
      return 'text-sky-300';
    case 'Potential':
      return 'text-amber-400';
    case 'Explore Further':
      return 'text-slate-300';
    case 'Poor Match':
      return 'text-rose-400';
  }
}

export function getPriorityTextStyle(priority: ApplicationPriority): string {
  switch (priority) {
    case 'HIGH PRIORITY':
      return 'text-emerald-400';
    case 'MEDIUM PRIORITY':
      return 'text-blue-400';
    case 'LOW PRIORITY':
      return 'text-amber-400';
    case 'LOW RELEVANCE':
      return 'text-slate-500';
  }
}

export function getVerificationTextStyle(status: VerificationStatus): string {
  switch (status) {
    case 'Verified Active':
      return 'text-emerald-400';
    case 'Collected':
      return 'text-sky-300';
    case 'Unverified':
      return 'text-amber-400';
    case 'Duplicate':
      return 'text-slate-400';
    case 'Reposted':
      return 'text-amber-300';
    case 'Expired/Unavailable':
      return 'text-rose-400';
    case 'Mock Demonstration':
      return 'text-violet-400';
  }
}

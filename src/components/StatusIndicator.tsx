import { AlertOctagon, AlertTriangle, CheckCircle2, MinusCircle } from 'lucide-react';
import type { StatusLevel } from '../types/sensor';
import { getStatusLabel } from '../utils/evaluation';

interface StatusIndicatorProps {
  level: StatusLevel;
  size?: 'sm' | 'md' | 'lg';
}

export function getStatusColorClass(level: StatusLevel): string {
  switch (level) {
    case 'normal':
      return 'text-emerald-400';
    case 'attention':
      return 'text-amber-400';
    case 'warning':
      return 'text-rose-400';
    case 'unavailable':
      return 'text-slate-400';
  }
}

export function getStatusDotBg(level: StatusLevel): string {
  switch (level) {
    case 'normal':
      return 'bg-emerald-400';
    case 'attention':
      return 'bg-amber-400';
    case 'warning':
      return 'bg-rose-400';
    case 'unavailable':
      return 'bg-slate-500';
  }
}

export function getStatusSurfaceClass(level: StatusLevel): string {
  switch (level) {
    case 'normal':
      return 'border-emerald-500/25 bg-emerald-500/[0.06]';
    case 'attention':
      return 'border-amber-500/30 bg-amber-500/[0.07]';
    case 'warning':
      return 'border-rose-500/35 bg-rose-500/[0.08]';
    case 'unavailable':
      return 'border-slate-600/30 bg-slate-800/30';
  }
}

export function StatusIndicator({ level, size = 'sm' }: StatusIndicatorProps) {
  const iconSize = size === 'lg' ? 'h-5 w-5' : size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const textSize =
    size === 'lg'
      ? 'text-base font-semibold'
      : size === 'md'
      ? 'text-sm font-medium'
      : 'text-xs font-medium';

  const Icon =
    level === 'normal'
      ? CheckCircle2
      : level === 'attention'
      ? AlertTriangle
      : level === 'warning'
      ? AlertOctagon
      : MinusCircle;

  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${textSize} ${getStatusColorClass(level)}`}>
      <Icon className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span>{getStatusLabel(level)}</span>
    </span>
  );
}

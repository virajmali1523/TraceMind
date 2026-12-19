import * as React from 'react';
import { cn } from '@/lib/utils';

export type SkeletonRadius = 'sm' | 'md' | 'lg' | 'full';
export type SkeletonVariant = 'rect' | 'text' | 'circle' | 'card';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  width?: string | number;
  height?: string | number;
  radius?: SkeletonRadius;
  variant?: SkeletonVariant;
  animate?: boolean;
}

const RADIUS_CLASS: Record<SkeletonRadius, string> = {
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-xl',
  full: 'rounded-full',
};

export function Skeleton({
  className,
  width,
  height,
  radius,
  variant = 'rect',
  animate = true,
  style,
  ...props
}: SkeletonProps) {
  const effectiveRadius: SkeletonRadius =
    radius ??
    (variant === 'circle'
      ? 'full'
      : variant === 'card'
        ? 'lg'
        : variant === 'text'
          ? 'sm'
          : 'md');

  const resolvedStyle: React.CSSProperties = {
    ...(width !== undefined ? { width: typeof width === 'number' ? `${width}px` : width } : {}),
    ...(height !== undefined ? { height: typeof height === 'number' ? `${height}px` : height } : {}),
    ...style,
  };

  return (
    <div
      aria-hidden="true"
      style={resolvedStyle}
      className={cn(
        'pointer-events-none select-none',
        animate ? 'tm-shimmer' : 'tm-shimmer-static',
        RADIUS_CLASS[effectiveRadius],
        variant === 'text' && 'h-3.5',
        className,
      )}
      {...props}
    />
  );
}

export function TextSkeleton({
  lines = 3,
  lastLineWidth = 'w-2/3',
  className,
}: {
  lines?: number;
  lastLineWidth?: string;
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={cn('space-y-2', className)}>
      {Array.from({ length: lines }).map((_, idx) => (
        <Skeleton
          key={idx}
          variant="text"
          className={idx === lines - 1 && lines > 1 ? lastLineWidth : 'w-full'}
        />
      ))}
    </div>
  );
}

export function AvatarSkeleton({
  size = 'md',
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizeClass = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  return <Skeleton variant="circle" className={cn('shrink-0', sizeClass, className)} />;
}

export function ButtonSkeleton({
  size = 'md',
  width = 'w-28',
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  width?: string;
  className?: string;
}) {
  const heightClass = size === 'sm' ? 'h-8' : size === 'lg' ? 'h-11' : 'h-10';
  return <Skeleton className={cn(heightClass, width, 'rounded-lg', className)} />;
}

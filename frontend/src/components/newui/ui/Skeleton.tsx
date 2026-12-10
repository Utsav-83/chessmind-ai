interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return <div aria-hidden className={`rounded-sm bg-raised ${className}`} />;
}

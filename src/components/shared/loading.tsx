export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse space-y-6">
      <div className="h-10 w-56 rounded-control bg-line" />
      <div className="h-24 rounded-card bg-line/70" />
      <div className="h-72 rounded-card bg-line/70" />
    </div>
  );
}

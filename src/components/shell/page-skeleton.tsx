// The desk's page placeholder while a page loads: shown by the admin layout
// on first load and by app/admin/loading.tsx on every move between pages, so
// a slow page never looks frozen.
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-4 px-(--gutter) pt-6">
      <Skel className="h-7 w-48" />
      <Skel className="h-4 w-80" />
      <Skel className="h-40 w-full max-w-3xl" />
    </div>
  );
}

export function Skel({ className }: { className: string }) {
  return <span aria-hidden className={`block animate-pulse rounded-sm bg-skel ${className}`} />;
}

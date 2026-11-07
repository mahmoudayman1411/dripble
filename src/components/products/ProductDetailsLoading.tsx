import { Skeleton } from "@/components/ui/skeleton";

export function ProductDetailsLoading() {
  return (
    <main className="min-h-screen bg-background py-8" aria-busy="true" aria-label="Loading product details">
      <div className="mx-auto max-w-screen-xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center gap-2" aria-hidden="true">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-4" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-4" />
          <Skeleton className="h-4 w-28" />
        </div>

        <div className="grid gap-10 lg:grid-cols-2">
          <section className="min-w-0" aria-hidden="true">
            <Skeleton className="aspect-square w-full rounded-2xl" />
            <div className="mt-4 flex gap-3 overflow-hidden">
              {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-20 w-20 shrink-0 rounded-xl" />)}
            </div>
          </section>

          <section className="flex flex-col gap-5" aria-hidden="true">
            <div className="space-y-3">
              <Skeleton className="h-3 w-36" />
              <Skeleton className="h-9 w-4/5" />
              <Skeleton className="h-4 w-44" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-8 w-36" />
              <Skeleton className="h-5 w-24" />
            </div>
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-4 w-24" />
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-10 w-16 rounded-xl" />)}
              </div>
            </div>
            <div className="flex items-center gap-4">
              <Skeleton className="h-11 w-32 rounded-xl" />
              <Skeleton className="h-4 w-40" />
            </div>
            <Skeleton className="h-12 w-full rounded-xl sm:w-64" />
            <Skeleton className="h-4 w-32" />
          </section>
        </div>
      </div>
    </main>
  );
}

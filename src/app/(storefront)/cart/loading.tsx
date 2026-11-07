export default function Loading() {
  return (
    <div className="min-h-screen py-8">
      <div className="container mx-auto px-4">

        {/* Title skeleton */}
        <div className="mb-8 h-8 w-48 animate-pulse rounded bg-muted" />

        <div className="grid gap-8 lg:grid-cols-3">

          {/* ITEMS */}
          <div className="lg:col-span-2 space-y-4">

            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="flex gap-4 rounded-2xl border p-6 animate-pulse"
              >
                {/* IMAGE */}
                <div className="h-24 w-24 rounded-xl bg-muted" />

                {/* INFO */}
                <div className="flex flex-1 flex-col gap-3">

                  {/* title */}
                  <div className="h-4 w-1/3 bg-muted rounded" />

                  {/* brand/category */}
                  <div className="space-y-2">
                    <div className="h-3 w-1/4 bg-muted rounded" />
                    <div className="h-3 w-1/5 bg-muted rounded" />
                  </div>

                  {/* quantity + price */}
                  <div className="mt-auto flex justify-between pt-4">
                    <div className="h-8 w-24 bg-muted rounded-lg" />
                    <div className="h-4 w-16 bg-muted rounded" />
                  </div>

                </div>
              </div>
            ))}

          </div>

          {/* SUMMARY */}
          <div>
            <div className="sticky top-24 rounded-2xl border p-6 animate-pulse">

              {/* title */}
              <div className="h-5 w-1/3 bg-muted rounded mb-6" />

              {/* lines */}
              <div className="space-y-3">
                <div className="h-4 w-full bg-muted rounded" />
                <div className="h-4 w-2/3 bg-muted rounded" />
                <div className="h-4 w-1/2 bg-muted rounded" />
              </div>

              <div className="my-6 h-px bg-muted" />

              {/* total */}
              <div className="h-5 w-1/2 bg-muted rounded" />

              {/* button */}
              <div className="mt-6 h-10 w-full bg-muted rounded-xl" />
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
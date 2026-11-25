import { Skeleton } from "@/components/ui/skeleton";

/** Step 3 while the plan is being built: the shapes of what arrives (the sound, music and words panels). */
export default function EditorSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="space-y-3 rounded-2xl border border-gray-200 p-4 dark:border-gray-800">
        <div className="flex items-center gap-3">
          <div className="me-auto space-y-1.5">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-3 w-80" />
          </div>
          <Skeleton className="h-9 w-20 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>
        {[5, 2, 6].map((rows, i) => (
          <div key={i} className="space-y-2 rounded-2xl bg-gray-50 p-4 dark:bg-white/[0.04]">
            <Skeleton className="h-4 w-24" />
            {Array.from({ length: rows }, (_, k) => (
              <Skeleton key={k} className="h-8 w-full" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

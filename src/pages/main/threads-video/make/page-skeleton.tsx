import { Skeleton } from "@/components/ui/skeleton";

/** A shimmer bar of the editor's dark surfaces. */
function Bar({ className }: { className: string }) {
  return (
    <Skeleton
      className={`dark:from-[#232323] dark:via-[#2E2E2E] dark:to-[#232323] ${className}`}
    />
  );
}

/** A panel of the editor, as drawn when loaded (border, header line). */
function Panel({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`flex min-h-0 flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3 dark:border-[#2A2A2A] dark:bg-[#161616] ${className}`}
    >
      <Bar className="h-3 w-16 rounded" />
      {children}
    </div>
  );
}

/**
 * What the make page shows while the post and the video load (30/11/2026: two plain grey blocks looked broken): the
 * page's own shape — the post row, the editor's top bar, its three columns, the phone and the timeline — so what
 * comes next is where the eye already is.
 */
export function MakePageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy aria-live="polite">
      {/* The post the video is made from */}
      <div className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3.5 dark:border-gray-800 dark:bg-white/[0.03]">
        <Bar className="size-10 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Bar className="h-3 w-40 rounded" />
          <Bar className="h-3 w-3/4 max-w-xl rounded" />
        </div>
        <Bar className="hidden h-9 w-24 rounded-lg sm:block" />
      </div>

      <div className="flex flex-col gap-3 lg:h-[max(40rem,calc(100dvh-16rem))] lg:flex-row">
        {/* The editor */}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* Top bar: lengths, the meter, the buttons */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 dark:border-[#2A2A2A] dark:bg-[#161616]">
            {[0, 1, 2, 3].map((i) => (
              <Bar key={i} className="h-8 w-16 rounded-full" />
            ))}
            <Bar className="ms-2 h-4 w-24 rounded" />
            <div className="ms-auto flex gap-2">
              <Bar className="h-9 w-28 rounded-full" />
              <Bar className="h-9 w-24 rounded-full" />
              <Bar className="h-9 w-28 rounded-full" />
            </div>
          </div>

          {/* The three columns */}
          <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[1.1fr_1fr_1fr]">
            <Panel className="">
              <div className="grid grid-cols-2 gap-2">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="flex flex-col gap-2 rounded-lg border border-gray-200 p-2.5 dark:border-[#2A2A2A]"
                  >
                    <div className="flex items-center gap-2">
                      <Bar className="size-6 rounded-full" />
                      <Bar className="h-2.5 w-16 rounded" />
                    </div>
                    <Bar className="h-2.5 w-full rounded" />
                    <Bar className="h-2.5 w-4/5 rounded" />
                    <Bar className="h-2.5 w-3/5 rounded" />
                  </div>
                ))}
              </div>
            </Panel>
            <Panel className="hidden md:flex">
              <div className="flex items-center gap-2">
                <Bar className="size-9 rounded-full" />
                <div className="flex flex-col gap-1.5">
                  <Bar className="h-3 w-24 rounded" />
                  <Bar className="h-2.5 w-14 rounded" />
                </div>
              </div>
              <Bar className="h-24 w-full rounded-lg" />
              <Bar className="mt-auto h-9 w-full rounded-full" />
              <Bar className="h-9 w-full rounded-full" />
            </Panel>
            <Panel className="hidden md:flex">
              <Bar className="h-3 w-3/4 rounded" />
              <Bar className="h-10 w-2/3 rounded-lg" />
              <Bar className="h-3 w-full rounded" />
              <Bar className="h-3 w-5/6 rounded" />
              <Bar className="mt-2 h-16 w-full rounded-lg" />
            </Panel>
          </div>

          {/* The timeline */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-[#2A2A2A] dark:bg-[#161616]">
            <Bar className="mb-1 h-2.5 w-full rounded" />
            {["w-1/3", "w-11/12", "w-10/12", "w-2/3", "w-full"].map((w, i) => (
              <div key={i} className="flex items-center gap-3">
                <Bar className="h-5 w-16 shrink-0 rounded" />
                <Bar className={`h-5 rounded ${w}`} />
              </div>
            ))}
          </div>
        </div>

        {/* The phone */}
        <div className="hidden w-[18rem] shrink-0 items-start justify-center lg:flex">
          <div className="aspect-[9/19.5] w-full rounded-[2.6rem] border-[6px] border-gray-200 bg-white p-2 dark:border-[#2A2A2A] dark:bg-[#111]">
            <div className="flex h-full flex-col gap-2 rounded-[2rem] bg-gray-100 p-4 pt-16 dark:bg-[#1B1B1B]">
              <Bar className="h-28 w-full rounded-xl" />
              <Bar className="mt-auto h-3 w-24 self-end rounded" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

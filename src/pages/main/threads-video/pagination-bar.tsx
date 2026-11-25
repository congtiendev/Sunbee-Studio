import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { useTranslations } from "@/i18n";

type Entry = { kind: "page"; n: number } | { kind: "gap"; key: string };

/** The page numbers to show: the first, the last and the ones around the current page, with "…" for the gaps. */
function pageList(page: number, pages: number): Entry[] {
  const numbers = [...new Set([1, pages, page - 1, page, page + 1])]
    .filter((n) => n >= 1 && n <= pages)
    .sort((a, b) => a - b);
  const out: Entry[] = [];
  numbers.forEach((n, i) => {
    const prev = numbers[i - 1];
    if (prev !== undefined) {
      // One hidden page is shown as itself: "…" for a single number would only be longer.
      if (n - prev === 2) out.push({ kind: "page", n: prev + 1 });
      else if (n - prev > 2) out.push({ kind: "gap", key: `gap-${prev}` });
    }
    out.push({ kind: "page", n });
  });
  return out;
}

/** "Showing 13–24 of 87" and the page numbers, below the grid of posts. */
export function PaginationBar({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const t = useTranslations("threadsVideo.pagination");
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  // Room on the right (pe-16) for the app's floating assistant button.
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pe-16 pt-2">
      <span className="text-sm text-gray-500 dark:text-gray-400">
        {t("range", { from, to, total })}
      </span>
      {pages > 1 && (
        <Pagination className="mx-0 w-auto justify-end">
          <PaginationContent className="gap-1">
            <PaginationItem>
              <PaginationPrevious
                href="#"
                size="sm"
                variant="outline"
                text={t("previous")}
                disabled={page <= 1}
                onClick={(e) => {
                  e.preventDefault();
                  if (page > 1) onPage(page - 1);
                }}
              />
            </PaginationItem>
            {pageList(page, pages).map((entry) =>
              entry.kind === "page" ? (
                <PaginationItem key={entry.n}>
                  <PaginationLink
                    href="#"
                    size="icon-sm"
                    isActive={entry.n === page}
                    onClick={(e) => {
                      e.preventDefault();
                      onPage(entry.n);
                    }}
                  >
                    {entry.n}
                  </PaginationLink>
                </PaginationItem>
              ) : (
                <PaginationItem key={entry.key}>
                  <PaginationEllipsis />
                </PaginationItem>
              ),
            )}
            <PaginationItem>
              <PaginationNext
                href="#"
                size="sm"
                variant="outline"
                text={t("next")}
                disabled={page >= pages}
                onClick={(e) => {
                  e.preventDefault();
                  if (page < pages) onPage(page + 1);
                }}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </div>
  );
}

import { Input } from "@/components/ui/input";
import { SearchIcon, XIcon } from "@/icons";

/** The library's round search bar: big, soft grey, with a clear button. */
export default function SearchField({
  value,
  onChange,
  placeholder,
  clearLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  clearLabel: string;
}) {
  return (
    <div className="relative max-w-2xl">
      <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-12 rounded-full border-transparent bg-gray-100 ps-12 pe-11 shadow-none [&::-webkit-search-cancel-button]:hidden dark:border-transparent dark:bg-white/[0.06]"
      />
      {value && (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={() => onChange("")}
          className="absolute end-3 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-gray-200"
        >
          <XIcon className="size-4" />
        </button>
      )}
    </div>
  );
}

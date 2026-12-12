/** A name for the address: lower case, Vietnamese marks taken off, words joined by "-" (`fallback` when nothing is left). */
export function slugOf(name: string, fallback = "item"): string {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || fallback
  );
}

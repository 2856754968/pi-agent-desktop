import books from "./home-token-books-data.json" with { type: "json" };
// The initial total, not the live range, controls the draw. Keep a quarter
// of large visits open to every book, including the original short works.
function visitBookIndex(total: number, seed: number) {
  const eligible = books.filter(book => book.tokens <= total);
  const largeVisit = total >= 10_000_000;
  if (largeVisit && seed >= .25) {
    const collections = eligible.filter(book => book.collection && book.tokens >= 1_000_000);
    const readable = collections.filter(book => book.tokens >= total / 100);
    const pool = readable.length >= 3 ? readable : collections.slice(-3);
    const offset = Math.floor((seed - .25) / .75 * pool.length);
    return books.indexOf(pool[Math.min(offset, pool.length - 1)]);
  }
  return Math.min(eligible.length - 1, Math.floor(seed * (largeVisit ? 4 : 1) * eligible.length));
}

/** Reference editions from dsh-claude-style and the sources in the catalog.
 * A narrower range may temporarily need a shorter work. */
export function tokenBook(tokens: number | null | undefined, pick: number, visitTokens?: number | null) {
  if (tokens == null || !Number.isFinite(tokens) || tokens < books[0].tokens) return null;
  const seed = Number.isFinite(pick) ? Math.max(0, Math.min(1, pick)) : 0;
  let index = visitTokens != null && visitTokens >= books[0].tokens
    ? visitBookIndex(visitTokens, seed)
    : Math.min(books.length - 1, Math.floor(seed * books.length));
  while (index >= 0 && tokens < books[index].tokens) index--;
  if (index < 0) return null;
  const book = books[index];
  return { ...book, count: Math.round(tokens / book.tokens) };
}

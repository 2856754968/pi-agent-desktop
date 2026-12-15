import assert from "node:assert/strict";
import test from "node:test";
import { tokenBook } from "./home-token-books.ts";
import books from "./home-token-books-data.json" with { type: "json" };
test("large totals do not always select 1984; a fixed pick stays stable across ranges", () => {
  const total = 29835 * 136278;
  assert.notEqual(tokenBook(total, 0.1).key, tokenBook(total, 0.95).key);
  assert.equal(tokenBook(total, 0.55).key, tokenBook(total / 10, 0.55).key);
  assert.equal(tokenBook(total, 0).count, Math.round(total / 7607));
});
test("large collections cover millions through billions, with sources or exact component sums", () => {
  assert.ok(books.length >= 100);
  const byKey = new Map(books.map(book => [book.key, book]));
  for (const book of books.filter(book => book.tokens > 2_000_000 && !book.key.endsWith(".fourClassics"))) {
    assert.equal(book.collection, true);
    if (book.members) {
      assert.equal(new Set(book.members).size, book.members.length);
      assert.equal(book.tokens, book.members.reduce((sum, key) => sum + byKey.get(key).tokens, 0), book.key);
    } else {
      assert.match(book.source, /^https?:\/\//);
      assert.ok(book.estimate);
    }
  }
  assert.equal(byKey.get("home.reference.sikuQuanshu").tokens, 800_000_000);
  assert.equal(byKey.get("home.reference.classicsLibrary10").tokens, 2_250_000_000);
});

test("a high-usage visit favors readable counts without losing variety or rerolling on refresh", () => {
  const total = 4_000_000_000;
  const picks = Array.from({ length: 100 }, (_, i) => tokenBook(total, i / 100, total));
  assert.ok(picks.filter(book => book.collection && book.count <= 100).length >= 75);
  assert.ok(new Set(picks.map(book => book.key)).size > 10);
  assert.ok(picks.some(book => !book.collection));
  const selected = tokenBook(total, .9, total);
  assert.equal(tokenBook(total * 2, .9, total).key, selected.key);
  assert.equal(tokenBook(7607, .9, total).count, 1);
  assert.equal(tokenBook(total, .9, total).key, selected.key);
  assert.equal(tokenBook(4_500_000_000, 1, total).count, 2);
  assert.ok(tokenBook(100_000_000, .5, 100_000_000).tokens >= 1_000_000);
  assert.ok(tokenBook(1e13, .5, 1e13).tokens >= 800_000_000);
  assert.equal(tokenBook(null, .9, total), null);
});

test("unknown, invalid and small totals do not claim a whole book", () => {
  for (const value of [null, undefined, NaN, Infinity, -1, 7606]) assert.equal(tokenBook(value, .5), null);
  assert.equal(tokenBook(7607, .99).count, 1);
});
test("the catalog remains ordered, unique and every book can be selected", () => {
  assert.equal(new Set(books.map(book => book.key)).size, books.length);
  for (const [index, book] of books.entries()) {
    assert.ok(Number.isInteger(book.tokens) && book.tokens > 0);
    if (index > 0) assert.ok(book.tokens >= books[index - 1].tokens, `${book.key} is out of order`);
    assert.ok(book.title.zh && book.title.en);
    const result = tokenBook(book.tokens * 3, (index + .5) / books.length);
    assert.equal(result.key, book.key);
    assert.equal(result.count, 3);
  }
});
test("collections distinguish the Holmes canon from Adventures and keep whole-series lengths", () => {
  assert.ok(books.length >= 60);
  const holmes = books.find((book) => book.key.endsWith("sherlockComplete"));
  const adventures = books.find((book) => book.key.endsWith("homeBookSherlockHolmes"));
  assert.equal(holmes.collection, true);
  assert.equal(adventures.collection, false);
  assert.ok(holmes.tokens > adventures.tokens * 5);
  for (const key of ["homeBookHarryPotter", "homeBookLordOfTheRings", "threeBodyComplete", "fourClassics", "sherlockComplete"]) {
    const index = books.findIndex((book) => book.key.endsWith(key));
    const result = tokenBook(books[index].tokens * 2, (index + .5) / books.length);
    assert.equal(result.collection, true);
    assert.equal(result.count, 2);
  }
});

/**
 * Like Promise.all(items.map(fn)), but with at most `limit` calls running at
 * once, so a long list doesn't fire hundreds of database requests together
 * (the database queues them and every page slows down). Results keep the
 * order of `items`; the first failure rejects, as Promise.all does.
 */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}

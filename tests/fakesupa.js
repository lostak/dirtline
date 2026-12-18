// A stand-in for the supabase-js client: every query is recorded as a chain of [method, ...args] and
// answered by `answer(table, chain)` -> { data, error }. rpc(name, args) is answered by `answer('rpc:' + name, args)`.
export function fakeSupabase(answer) {
  const log = [];
  const builder = (table) => {
    const chain = [];
    const b = {};
    for (const m of ['select', 'eq', 'is', 'order', 'limit', 'insert', 'upsert', 'update', 'maybeSingle', 'single']) {
      b[m] = (...args) => { chain.push([m, ...args]); return b; };
    }
    b.then = (res, rej) => Promise.resolve().then(() => answer(table, chain)).then(res, rej);
    log.push({ table, chain });
    return b;
  };
  return {
    log,
    from: (t) => builder(t),
    rpc: async (name, args) => { log.push({ rpc: name, args }); return answer('rpc:' + name, args); },
  };
}

export function withStorage(fn) {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  return Promise.resolve().then(() => fn(store)).finally(() => { delete globalThis.localStorage; });
}

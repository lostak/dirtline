// One shared Supabase client (supabase-js, vendored) for realtime riding and, later, sign-in.
// Loaded on demand so the game starts without it. Leaderboards keep using plain fetch (online.js).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../online.js';

let client = null;
function loadLib() {
  return new Promise((res, rej) => {
    if (window.supabase) return res(window.supabase);
    const sc = document.createElement('script');
    sc.src = new URL('../../vendor/supabase.js', import.meta.url).href;
    sc.onload = () => (window.supabase ? res(window.supabase) : rej(new Error('online library missing')));
    sc.onerror = () => rej(new Error('Could not load the online library'));
    document.head.appendChild(sc);
  });
}
export function supabaseClient() {
  if (!client) {
    client = loadLib().then((sb) => sb.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, detectSessionInUrl: true, autoRefreshToken: true },
      realtime: { params: { eventsPerSecond: 20 } },
    }));
    client.catch(() => { client = null; });
  }
  return client;
}

// Optional host capabilities (Claude artifact runtime). Everything degrades gracefully.
const use = (name) => (window.claude?.use ? Promise.race([window.claude.use(name).catch(() => null), new Promise(r => setTimeout(() => r(null), 10000))]) : Promise.resolve(null));
export const host = { db: use('db'), downloads: use('downloads') };

export function store(key, val) {
  try { if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null'); localStorage.setItem(key, JSON.stringify(val)); } catch { return null; }
}

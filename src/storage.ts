/** Browser preferences are optional; malformed or disabled storage must not stop play. */
export function saved<T>(key: string, fallback: T): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (typeof fallback === 'number') return (typeof value === 'number' && Number.isFinite(value) ? value : fallback) as T;
    if (typeof fallback === 'boolean' || typeof fallback === 'string') return (typeof value === typeof fallback ? value : fallback) as T;
    if (Array.isArray(fallback)) {
      if (!Array.isArray(value)) return fallback;
      const clean = key === 'worlds-bookmarks' ? value.filter(v => Number.isSafeInteger(v) && v >= 0) : value.filter(v => typeof v === 'string').map(v => v.slice(0, 100));
      return [...new Set(clean)].slice(0, 500) as T;
    }
    if (key === 'worlds-profile' && value && typeof value === 'object') {
      const v = value as Record<string, unknown>;
      if (typeof v.name === 'string' && typeof v.avatarId === 'string') {
        const outfit:Record<string,string> = {};
        if (v.outfit && typeof v.outfit==='object' && !Array.isArray(v.outfit)) for (const [slot,id] of Object.entries(v.outfit)) {
          if((slot==='boots'||slot==='trousers')&&typeof id==='string'&&['alpine','ember','polar'].includes(id))outfit[slot]=id;
          if(slot==='pack'&&(id==='none'||id==='trail'))outfit.pack=id;
          if(slot==='accent'&&typeof id==='string'&&/^#[a-f0-9]{6}$/i.test(id))outfit.accent=id;
          if(slot==='suit'&&typeof id==='string'&&['alpine','ember','polar'].includes(id))outfit.suit=id;
          if (['upper','lower','shoes','head'].includes(slot)&&typeof id==='string'&&/^3d-[a-z0-9_-]{1,60}$/.test(id)) outfit[slot]=id;
        }
        return { name:v.name.replace(/[\u0000-\u001f]/g,'').trim().slice(0,24)||(fallback as {name:string}).name, avatarId:v.avatarId.slice(0,100),outfit } as T;
      }
    }
    return fallback;
  } catch { return fallback; }
}
export function saveStored(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }


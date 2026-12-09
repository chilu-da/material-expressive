'use strict';

const Journal = (() => {
  const samples = [
    {
      id: 'sample-toast', shop: '喫茶 しらかわ', area: '清澄白河', day: '2026-12-08',
      order: 'トースト、アイスコーヒー', category: 'coffee',
      note: '奥の窓側に座った。トーストは耳までさくさく。平日の朝は空いていた。',
      image: 'assets/toast.jpg', favorite: false, sample: true,
    },
    {
      id: 'sample-pudding', shop: '珈琲 白樺', area: '神保町', day: '2026-12-05',
      order: 'プリン、ブレンド', category: 'sweets',
      note: 'かためのプリン。カラメルは苦め。次は深煎りと一緒に頼む。',
      image: 'assets/pudding.jpg', favorite: true, sample: true,
    },
    {
      id: 'sample-napolitan', shop: '喫茶 かもめ', area: '蔵前', day: '2026-12-02',
      order: 'ナポリタン', category: 'meal',
      note: '昼過ぎに入ったらカウンターが空いていた。ピーマン多め。',
      image: 'assets/napolitan.jpg', favorite: false, sample: true,
    },
    {
      id: 'sample-november', shop: '喫茶 こみち', area: '西荻窪', day: '2026-11-24',
      order: 'カフェオレ', category: 'coffee',
      note: '牛乳が多め。駅から少し歩く。',
      image: '', favorite: false, sample: true,
    },
  ];
  const sampleImages = new Set(samples.map(entry => entry.image));
  const categories = new Set(['coffee', 'sweets', 'meal', 'other']);
  const stateKey = 'cafe-journal-v2';
  const legacyKey = 'material-expressive-posts-v1';
  let database;
  let useLocal = false;

  function newId() {
    return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function dayKey(date = new Date()) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return [String(date.getFullYear()).padStart(4, '0'), month, day].join('-');
  }

  function validDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T12:00:00');
    return !Number.isNaN(date.valueOf()) && dayKey(date) === value && value.slice(0, 4) !== '0000';
  }

  function safeImage(value) {
    return typeof value === 'string' && (sampleImages.has(value) ||
      /^data:image\/(jpeg|png|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(value)) ? value : '';
  }

  function readBackup(raw) {
    if (raw?.version === 1 && Array.isArray(raw.posts) && raw.profile) {
      const entries = raw.posts.filter(post => typeof post?.text === 'string' && post.text.trim()).map((post, index) => {
        const time = new Date(post.created);
        const firstLine = post.text.trim().split('\n')[0];
        return {
          id: 'legacy-' + index + '-' + String(post.id || ''), shop: firstLine.slice(0, 80), area: '', order: '', category: 'other',
          day: Number.isNaN(time.valueOf()) ? dayKey() : dayKey(time),
          note: post.text.trim(), favorite: !!post.saved, image: safeImage(post.image), sample: false,
        };
      });
      return { version: 2, entries };
    }
    if (raw?.version !== 2 || !Array.isArray(raw.entries)) throw new Error('バックアップの形式が違います');
    const ids = new Set();
    const entries = raw.entries.map(entry => {
      if (!entry || typeof entry.shop !== 'string' || !entry.shop.trim() || !validDay(entry.day) ||
          typeof entry.id !== 'string' || !entry.id || ids.has(entry.id) ||
          !categories.has(entry.category) || typeof entry.area !== 'string' ||
          typeof entry.order !== 'string' || typeof entry.note !== 'string' ||
          typeof entry.image !== 'string' || safeImage(entry.image) !== entry.image ||
          typeof entry.favorite !== 'boolean') throw new Error('バックアップの記録に不備があります');
      ids.add(entry.id);
      const { id, shop, area, order, category, day, note, favorite, image } = entry;
      return { id, shop, area, order, category, day, note, favorite, image, sample: entry.sample === true };
    });
    return { version: 2, entries };
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) return reject(new Error('保存領域を開けません'));
      const request = indexedDB.open('material-expressive-posts', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('state');
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => reject(request.error);
    });
  }

  function get(key) {
    return new Promise((resolve, reject) => {
      const request = database.transaction('state').objectStore('state').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function localRecord(key) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : undefined;
    } catch {
      return undefined;
    }
  }

  async function init() {
    let current;
    let legacy;
    try {
      database = await openDatabase();
      [current, legacy] = await Promise.all([get(stateKey), get('app')]);
    } catch {
      useLocal = true;
      current = localRecord(stateKey);
    }
    current ||= localRecord(stateKey);
    legacy ||= localRecord(legacyKey);
    if (current) return readBackup(current);
    if (legacy) return readBackup(legacy);
    return { version: 2, entries: samples.map(entry => ({ ...entry })) };
  }

  function write(fallback, change) {
    if (useLocal) {
      return Promise.resolve().then(() => {
        const next = structuredClone(localRecord(stateKey) || fallback);
        change(next);
        localStorage.setItem(stateKey, JSON.stringify(next));
        return next;
      });
    }
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('state', 'readwrite');
      const store = transaction.objectStore('state');
      const request = store.get(stateKey);
      let next;
      let failure;
      request.onsuccess = () => {
        try {
          next = structuredClone(request.result || fallback);
          change(next);
          store.put(next, stateKey);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(next);
      transaction.onabort = () => reject(failure || transaction.error || new Error('保存できませんでした'));
    });
  }

  return { dayKey, init, newId, readBackup, validDay, write };
})();

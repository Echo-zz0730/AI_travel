// v1.0 兼容 JSON 存储：画像/旧日志仍可读写；SQLite 主数据层见 db.js
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(here, 'data');
const DB_FILE = join(DATA_DIR, 'store.json');

const DEFAULT_DB = {
  profile: {
    userId: 'demo-user',
    nickname: '旅行者',
    personaId: 'gentle',
    persona: null,
    contact: { name: '', phone: '' },
    language: 'en',
    budgetHabit: 2000,
    travelPrefs: ['美食', '人文'],
    updatedAt: null
  },
  chats: [],
  trips: [],
  sos: []
};

let cache = null;

function ensureDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}

export function load() {
  if (cache) return cache;
  ensureDir();
  try {
    const raw = readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    cache = Object.assign({}, DEFAULT_DB, parsed);
    cache.profile = Object.assign({}, DEFAULT_DB.profile, parsed.profile || {});
    cache.chats = Array.isArray(parsed.chats) ? parsed.chats : [];
    cache.trips = Array.isArray(parsed.trips) ? parsed.trips : [];
    cache.sos = Array.isArray(parsed.sos) ? parsed.sos : [];
  } catch (e) {
    cache = JSON.parse(JSON.stringify(DEFAULT_DB));
  }
  return cache;
}

export function save() {
  ensureDir();
  const db = load();
  writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  return db;
}

export function reset() {
  cache = JSON.parse(JSON.stringify(DEFAULT_DB));
  save();
  return cache;
}

export function addChat(entry) {
  const db = load();
  db.chats.unshift(entry);
  db.chats = db.chats.slice(0, 200);
  save();
}

export function addTrip(trip) {
  const db = load();
  db.trips = db.trips.filter((t) => t.id !== trip.id);
  db.trips.unshift(trip);
  db.trips = db.trips.slice(0, 20);
  save();
}

export function addSos(record) {
  const db = load();
  db.sos.unshift(record);
  db.sos = db.sos.slice(0, 50);
  save();
}

export function getProfile() {
  return load().profile;
}

export function setProfile(patch) {
  const db = load();
  db.profile = Object.assign({}, db.profile, patch || {}, { updatedAt: new Date().toISOString() });
  save();
  return db.profile;
}

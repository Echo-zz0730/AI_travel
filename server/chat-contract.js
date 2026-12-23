// /api/chat 请求契约归一：兼容旧 {messages,facts,persona}，并新增/优先支持
// {message, history, memory, customPersona, personaId}。只有这里负责把前端字段转成内部表示。
import { resolvePersona, buildSystemPrompt } from './persona-prompts.js';

function str(v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max); }
function safeInt(v, max) { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(max, Math.round(n)) : null; }

function normalizeMessages(list, maxCount) {
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    if (!m || typeof m !== 'object') continue;
    const role = /^(assistant|ai|bot)$/i.test(String(m.role || '')) ? 'assistant' : (String(m.role || '').toLowerCase() === 'user' ? 'user' : '');
    if (!role) continue; // 永远不接受客户端传来的 system/developer 角色
    const content = str(m.content !== undefined ? m.content : m.text, 2000);
    if (content) out.push({ role, text: content });
  }
  return out.slice(-Math.max(1, maxCount || 20));
}

function normalizeFacts(body) {
  const b = body || {};
  const facts = {};
  const old = b.facts && typeof b.facts === 'object' && !Array.isArray(b.facts) ? b.facts : {};
  if (old.destination !== undefined) facts.destination = str(old.destination, 60);
  if (old.days !== undefined) { const n = safeInt(old.days, 60); if (n) facts.days = n; }
  if (old.budget !== undefined) { const n = safeInt(old.budget, 1000000); if (n) facts.budget = n; }
  if (old.companion !== undefined) facts.companion = str(old.companion, 40);
  if (Array.isArray(old.prefs)) facts.prefs = old.prefs.map((x) => str(x, 24)).filter(Boolean).slice(0, 12);

  const mem = b.memory && typeof b.memory === 'object' && !Array.isArray(b.memory) ? b.memory : null;
  if (mem) {
    if (Object.prototype.hasOwnProperty.call(mem, 'destination')) facts.destination = str(mem.destination, 60);
    if (Object.prototype.hasOwnProperty.call(mem, 'days')) { const n = safeInt(mem.days, 60); if (n) facts.days = n; else if (!mem.days) delete facts.days; }
    if (Object.prototype.hasOwnProperty.call(mem, 'budget')) { const n = safeInt(mem.budget, 1000000); if (n) facts.budget = n; else if (!mem.budget) delete facts.budget; }
    if (Object.prototype.hasOwnProperty.call(mem, 'companions')) facts.companion = str(mem.companions, 40);
    else if (Object.prototype.hasOwnProperty.call(mem, 'companion')) facts.companion = str(mem.companion, 40);
    if (Array.isArray(mem.preferences)) facts.prefs = mem.preferences.map((x) => str(x, 24)).filter(Boolean).slice(0, 12);
    else if (Array.isArray(mem.prefs)) facts.prefs = mem.prefs.map((x) => str(x, 24)).filter(Boolean).slice(0, 12);
  }
  if (facts.destination === '') delete facts.destination;
  if (facts.companion === '') delete facts.companion;
  return facts;
}

export function factsToMemory(facts) {
  const f = facts || {};
  return {
    destination: f.destination || '',
    days: f.days || 0,
    budget: f.budget || 0,
    companions: f.companion || '',
    preferences: Array.isArray(f.prefs) ? f.prefs.slice() : []
  };
}

/**
 * 返回 { ok:false,error } 或 { ok:true, ...normalized }。
 * - 新契约：message + history + memory + personaId + customPersona
 * - 旧契约：messages + facts + personaId/persona（预设 persona 文案被忽略，防止客户端篡改 System Prompt）
 */
export function normalizeChatRequest(body, profile) {
  const b = body && typeof body === 'object' ? body : {};
  const p = profile && typeof profile === 'object' ? profile : {};
  const useNew = Object.prototype.hasOwnProperty.call(b, 'message') || Object.prototype.hasOwnProperty.call(b, 'history');
  let messages;
  if (useNew) {
    messages = normalizeMessages(b.history, 20);
    const message = str(b.message, 2000);
    if (message) messages.push({ role: 'user', text: message });
  } else {
    messages = normalizeMessages(b.messages, 20);
  }
  if (!messages.length || !messages.some((m) => m.role === 'user')) {
    return { ok: false, error: 'message/messages 不能为空，且至少需要一条用户消息' };
  }

  let rawPersonaId = b.personaId;
  if (rawPersonaId === undefined || rawPersonaId === null || rawPersonaId === '') {
    if (b.customPersona && typeof b.customPersona === 'object') rawPersonaId = 'custom';
    else if (b.persona && typeof b.persona === 'object' && b.persona.id) rawPersonaId = b.persona.id;
    else rawPersonaId = p.personaId || 'gentle';
  }
  const lower = String(rawPersonaId).trim().toLowerCase().replace(/[\s_-]+/g, '');
  const isCustomInput = lower === 'custom' || /^custom/.test(lower);
  let customPersona = b.customPersona && typeof b.customPersona === 'object' ? b.customPersona : null;
  // 旧版自定义人格客户端把字段放在 persona 中；仅 custom 允许读取白名单字段，预设永远忽略客户端 persona。
  if (isCustomInput && !customPersona && b.persona && typeof b.persona === 'object') customPersona = b.persona;
  if (isCustomInput && !customPersona && p.persona && typeof p.persona === 'object') customPersona = p.persona;

  const resolved = resolvePersona({ personaId: rawPersonaId, customPersona });
  const facts = normalizeFacts(b);
  const systemPrompt = buildSystemPrompt(resolved, facts);
  return {
    ok: true,
    personaId: resolved.publicId,
    personaName: resolved.name,
    personaKey: resolved.canonical,
    persona: resolved.localPersona,
    personaPublic: { personaId: resolved.publicId, personaName: resolved.name },
    customPersona: resolved.isCustom ? {
      name: resolved.name, userTitle: resolved.userTitle, catchphrase: resolved.catchphrase,
      tone: resolved.tone, interests: resolved.interests.join('、')
    } : null,
    systemPrompt,
    messages,
    facts,
    memory: factsToMemory(facts)
  };
}

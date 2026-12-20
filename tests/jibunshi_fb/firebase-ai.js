// 試験用のにせもの（Firebase AI Logic の代わり。自分史の試験用）。
// 呼び出しを window.__ai.calls に残す。答えは window.__aiReplies の chapter、question、text から返す。
// window.__aiFail に chapter、question、text のどれかがあれば、その呼び出しでエラーを出す。
const mk = type => (p = {}) => Object.assign({type}, p);
export const Schema = { string: mk('string'), boolean: mk('boolean'), number: mk('number'), integer: mk('integer'), array: mk('array'), object: mk('object') };
export class AgentPlatformBackend { constructor(location){ this.backendType = 'AGENT_PLATFORM'; this.location = location || 'global'; } }
export function getAI(app, opt){ window.__ai = window.__ai || {calls: []}; window.__ai.backend = opt.backend; return {app, backend: opt.backend}; }
export function getGenerativeModel(ai, opt){
  const sc = opt.generationConfig && opt.generationConfig.responseSchema;
  const kind = sc && sc.properties && sc.properties.title ? 'chapter' : sc && sc.properties && sc.properties.question ? 'question' : 'text';
  window.__ai.model = opt.model;
  return { async generateContent(parts){
    window.__ai.calls.push({kind, parts: parts.map(p => typeof p === 'string' ? {text: p} : {mimeType: p.inlineData.mimeType, bytes: p.inlineData.data.length})});
    await new Promise(r => setTimeout(r, 30));
    const f = (window.__aiFail || {})[kind]; if (f) { const e = new Error(f.message || 'fail'); e.code = f.code; throw e; }
    const R = window.__aiReplies || {};
    const body = kind === 'text' ? String(R.text || '') : JSON.stringify(R[kind] || {});
    return { response: { text: () => body } };
  } };
}

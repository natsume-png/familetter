// 試験用のにせもの（Firebase AI Logic の代わり）。呼び出しを window.__ai.calls に残し、
// window.__aiReply の中身を、AIの答えとして返す。window.__aiFail があれば、その形のエラーを出す。
const mk = type => (p = {}) => Object.assign({type}, p);
export const Schema = { string: mk('string'), boolean: mk('boolean'), number: mk('number'), integer: mk('integer'),
  array: mk('array'), object: mk('object'), enumString: mk('string') };
export class AgentPlatformBackend { constructor(location){ this.backendType = 'AGENT_PLATFORM'; this.location = location || 'global'; } }
export class GoogleAIBackend { constructor(){ this.backendType = 'GOOGLE_AI'; } }
export function getAI(app, opt){ window.__ai.backend = opt.backend; return {app, backend: opt.backend}; }
export function getGenerativeModel(ai, opt){
  window.__ai.model = opt.model; window.__ai.generationConfig = opt.generationConfig;
  return { async generateContent(parts){
    window.__ai.calls.push(parts.map(p => typeof p === 'string' ? {text: p} : {mimeType: p.inlineData.mimeType, bytes: p.inlineData.data.length}));
    if (window.__aiFail) { const e = new Error(window.__aiFail.message || 'fail'); e.code = window.__aiFail.code; throw e; }
    const body = JSON.stringify(window.__aiReply || {people: []});
    return { response: { text: () => body } };
  } };
}

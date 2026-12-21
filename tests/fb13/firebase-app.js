// 試験用のにせもの（新しい版の Firebase の app の代わり。戸籍の写真を読む部品が使う）
export const SDK_VERSION = 'test';
export function initializeApp(cfg, name){ window.__ai = window.__ai || {calls: []}; window.__ai.app = {cfg, name}; return {cfg, name}; }

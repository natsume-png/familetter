// 試験用のにせもの（新しい版の Firebase の app の代わり）
export function initializeApp(cfg, name){ window.__ai = window.__ai || {calls: []}; window.__ai.appName = name; return { cfg, name }; }

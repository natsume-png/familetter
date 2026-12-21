// 試験用の、にせものの Cloud Functions の部品。サーバーは無いので、呼ぶと必ず失敗する。
export function getFunctions(app, region) { return { app, region }; }
export function httpsCallable(fns, name) { return async () => { const e = new Error('no server in this test: ' + name); e.code = 'functions/unavailable'; throw e; }; }

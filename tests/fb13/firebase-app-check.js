// 試験用のにせもの（App Check の代わり）
export class ReCaptchaEnterpriseProvider { constructor(siteKey){ this.siteKey = siteKey; } }
export class ReCaptchaV3Provider { constructor(siteKey){ this.siteKey = siteKey; } }
export function initializeAppCheck(app, opt){ window.__ai.appCheck = {app: app.name, siteKey: opt.provider.siteKey, refresh: opt.isTokenAutoRefreshEnabled}; return {}; }

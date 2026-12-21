// 料金の計算は、画面と同じ物（docs/plan/plan.js）を使う。
// Cloud Functions に置く時は functions のフォルダしか送られないので、functions/lib/plan.js に同じ物を置いている。
// 2つが同じかどうかは、試験（test/payjp.test.js）が確かめる。docs/plan/plan.js を直したら、functions/lib/plan.js にもコピーすること。
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('./plan.js', import.meta.url), 'utf8');
const noop = () => {};
const sandbox = { window: { addEventListener: noop }, document: { addEventListener: noop, querySelector: () => null }, console };
vm.runInNewContext(src, sandbox, { filename: 'plan.js' });
export const calc = sandbox.window.__flPlan.calc;
export const P = calc.P;

const st = async () => JSON.parse(await ev('JSON.stringify(Q.dbg.state())'));
await sleep(1200);
// 不开无敌：站到步枪兵视线里等死
await ev('Q.dbg.place(330, 592, 1); 0');
let dead = false;
for (let k = 0; k < 40; k++) { await sleep(150); const s = await st(); if (s.pl.dead) { dead = true; break; } }
console.log('died?', dead);
await sleep(250); await shot('dead');
await sleep(1500);
const s = await st(); console.log('after auto restart', JSON.stringify(s.pl), s.en.filter(e=>!e.alive).length);
// 帧耗时
const perf = await ev(`new Promise(res => { const ts = []; let last = performance.now(); let n = 0; const f = (t) => { ts.push(t - last); last = t; if (++n < 120) requestAnimationFrame(f); else { ts.shift(); ts.sort((a,b)=>a-b); res(JSON.stringify({ med: ts[ts.length>>1].toFixed(2), p95: ts[Math.floor(ts.length*0.95)].toFixed(2) })); } }; requestAnimationFrame(f); })`);
console.log('frame ms', perf);
const cpu = await ev(`(() => { const G = Q.dbg.G; const t0 = performance.now(); for (let i = 0; i < 30; i++) G.render(); return ((performance.now() - t0)/30).toFixed(2); })()`);
console.log('render cpu ms', cpu);

// 主角在各场景下的真实速度（px/实时秒）
await sleep(1200);
const run = async (label, setup, sec = 0.6) => {
  const r = JSON.parse(await ev(`(() => {
    const G = Q.dbg.G, pl = G.pl; ${setup}
    const xs = [], hs = [];
    for (let i = 0; i < ${Math.round(sec * 120)}; i++) { const x0 = pl.x; G.step(1/120); xs.push((pl.x - x0) * 120); hs.push(Q.F.hitstop > 0 ? 1 : 0); }
    G.render();
    const tail = xs.slice(30);
    return JSON.stringify({ min: Math.min(...tail).toFixed(1), max: Math.max(...tail).toFixed(1), hitstopSteps: hs.reduce((a,b)=>a+b,0), stop: G.stop.phase, marks: G.totalMarks(), ms: G.markScale.toFixed(2) });
  })()`));
  console.log(label.padEnd(22), JSON.stringify(r));
};
await ev('Q.dbg.G.paused = true; 0');
await run('普通奔跑', 'Q.dbg.place(80, 592, 1); Q.keyDown("KeyD");');
// 边跑边开火命中（顿帧）：把敌人放到前方
await run('奔跑中连续命中', 'Q.dbg.place(200, 592, 1); const e = G.en[0]; e.x = 330; e.y = 592; e.state = "pause"; e.st = 99; Q.keyDown("KeyD"); setTimeout(()=>{},0); for (let k=0;k<3;k++){} Q.keyDown("KeyJ"); G.step(1/120); Q.keyUp("KeyJ");', 0.8);
await run('场上有标记', 'Q.dbg.place(80, 592, 1); for (const e of G.en.slice(5,8)) { e.marks = 2; e.markT = 9; } Q.keyDown("KeyD");');
await run('时停中', 'for (const e of G.en) { e.marks = 0; } G.en[6].marks = 3; G.en[6].markT = 9; G.startStop(G.en[6]); Q.F.hitstop = 0; Q.dbg.place(80, 592, 1); Q.keyDown("KeyD");');
console.log('jumpVy in stop', await ev('(() => { const G = Q.dbg.G; Q.keyUp("KeyD"); Q.dbg.place(300,592,1); G.step(1/120); Q.keyDown("Space"); G.step(1/120); const v = G.pl.vy; Q.keyUp("Space"); return v; })()'));

const st = async () => JSON.parse(await ev('JSON.stringify(Q.dbg.state())'));
const E = async (i) => JSON.parse(await ev(`JSON.stringify((({x,y,state,marks,markT,frozen,special,alive}) => ({x:Math.round(x),y,state,marks,markT:+markT.toFixed(2),frozen,special,alive}))(Q.dbg.G.en[${i}]))`));
await sleep(1200);
// ---- 反制冻结：重甲 (#1) ----
await ev('Q.dbg.G.paused = true; Q.dbg.place(690, 592, 1); Q.dbg.advance(0.05); 0');
let wound = false;
for (let k = 0; k < 60; k++) { await ev('Q.dbg.advance(0.05); 0'); const e = await E(1); if (e.state === 'windup') { wound = true; break; } }
console.log('brute windup?', wound, JSON.stringify(await E(1)));
await shot('windup');
await ev('Q.keyDown("KeyK"); Q.dbg.advance(0.05); 0');
console.log('target', (await st()).pl.target);
await ev('Q.dbg.tap("KeyJ"); 0');
for (let k = 0; k < 40; k++) { await ev('Q.dbg.advance(0.02); 0'); const e = await E(1); if (e.frozen) break; }
console.log('after counter', JSON.stringify(await E(1)), 'ms', (await st()).markScale);
await ev('Q.dbg.advance(0.05); 0');
await shot('frozen');
await ev('Q.keyUp("KeyK"); Q.dbg.advance(3.8); 0');
console.log('after expiry', JSON.stringify(await E(1)));
await shot('drained');
// ---- 技能一 ----
await ev('Q.dbg.tap("Digit1"); Q.dbg.place(300, 592, 1); Q.dbg.advance(0.1); Q.keyDown("KeyK"); Q.dbg.advance(0.1); 0');
await ev('Q.dbg.tap("KeyJ"); 0');
for (let k = 0; k < 60; k++) { await ev('Q.dbg.advance(0.05); 0'); if ((await E(0)).marks > 0) break; }
console.log('marked trooper', JSON.stringify(await E(0)));
await shot('pre-slash');
await ev('Q.dbg.tap("KeyL", 0.01); 0');
await shot('slash');
console.log('after slash', JSON.stringify(await E(0)), JSON.stringify((await st()).pl));
await ev('Q.dbg.advance(0.25); 0');
await shot('slash2');
await ev('Q.keyUp("KeyK"); Q.dbg.advance(0.3); 0');

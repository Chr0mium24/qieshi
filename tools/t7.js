const st = async () => JSON.parse(await ev('JSON.stringify(Q.dbg.state())'));
const brief = (s) => JSON.stringify({ pl: [s.pl.x, s.pl.y, s.pl.ammo], stop: s.stop, marks: s.marks, ramp: s.ramp, shots: s.shots, en: s.en.filter(e => e.m || !e.alive).map(e => [e.t, e.alive, e.m, e.mt]) });
await sleep(1200);
await ev('Q.dbg.G.paused = true; Q.dbg.tap("Digit2"); Q.dbg.place(330, 512, 1); Q.dbg.advance(0.1); 0');
// 第一层台上 trooper #3 (456,512)；先标两层，再标另一个
await ev('Q.keyDown("KeyK"); Q.dbg.advance(0.1); 0');
console.log('t0', brief(await st()));
await ev('Q.dbg.tap("KeyJ"); Q.dbg.advance(0.7); Q.dbg.tap("KeyJ"); Q.dbg.advance(0.7); 0');
console.log('t1', brief(await st()));
await ev('Q.dbg.tap("KeyD"); Q.dbg.advance(0.05); Q.dbg.tap("KeyJ"); 0');
for (let k = 0; k < 80; k++) { await ev('Q.dbg.advance(0.03); 0'); if ((await st()).stop !== 'none') break; }
console.log('stop?', brief(await st()));
await ev('Q.dbg.advance(0.1); 0');
await shot('stop-start');
await ev('Q.keyUp("KeyK"); Q.keyDown("KeyD"); Q.dbg.advance(0.5); Q.keyDown("Space"); Q.dbg.advance(0.2); Q.keyUp("Space"); Q.dbg.advance(0.3); Q.keyUp("KeyD"); 0');
await shot('stop-move');
await ev('Q.keyDown("KeyK"); Q.dbg.advance(0.1); Q.dbg.tap("KeyJ"); Q.dbg.tap("KeyA"); Q.dbg.tap("KeyJ"); Q.dbg.advance(0.3); 0');
console.log('held', brief(await st()));
await shot('stop-held');
await ev('Q.keyUp("KeyK"); 0');
let phase = 'active';
for (let k = 0; k < 200; k++) { await ev('Q.dbg.advance(0.03); 0'); const s = await st(); if (s.stop !== phase) { phase = s.stop; console.log('phase ->', phase, brief(s)); if (phase === 'replay') { await ev('Q.dbg.advance(0.15); 0'); await shot('replay'); } if (phase === 'none') break; } }
await ev('Q.dbg.advance(0.03); 0'); await shot('settle');
await ev('Q.dbg.advance(0.3); 0'); await shot('settle2');
console.log('end', brief(await st()));

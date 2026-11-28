const st = async () => JSON.parse(await ev('JSON.stringify(Q.dbg.state().pl)'));
await sleep(1200);
// 蹬墙：中央塔左侧 x=592 墙面，从地面跳起贴墙
await ev('Q.dbg.G.paused = true; Q.dbg.place(560, 592, 1); Q.dbg.advance(0.1); Q.keyDown("KeyD"); Q.keyDown("Space"); Q.dbg.advance(0.25); Q.keyUp("Space"); 0');
// 塔底在 y=480，跳不到塔壁（塔是 13-29 行，悬空）；改用左侧外墙
await ev('Q.keyUp("KeyD"); Q.dbg.place(60, 592, -1); Q.dbg.advance(0.1); Q.keyDown("KeyA"); Q.keyDown("Space"); Q.dbg.advance(0.3); Q.keyUp("Space"); Q.dbg.advance(0.3); 0');
let s = await st(); console.log('wall slide', JSON.stringify(s), await ev('Q.dbg.G.pl.sliding'), await ev('Q.dbg.G.pl.wall'));
await shot('wallslide');
await ev('Q.dbg.tap("Space", 0.15); Q.keyUp("KeyA"); Q.dbg.advance(0.2); 0');
s = await st(); console.log('wall jump', JSON.stringify(s));
// 单向平台：站上第一层 (5..15,32) 再 S+跳 落下
await ev('Q.dbg.place(150, 512, 1); Q.dbg.advance(0.2); 0');
s = await st(); console.log('on platform', JSON.stringify(s));
await ev('Q.keyDown("KeyS"); Q.dbg.tap("Space"); Q.keyUp("KeyS"); Q.dbg.advance(0.5); 0');
s = await st(); console.log('dropped', JSON.stringify(s));
// 可变跳跃高度
await ev('Q.dbg.place(250, 592, 1); Q.dbg.advance(0.2); 0');
const h = async (dur) => { await ev(`Q.dbg.place(250, 592, 1); Q.dbg.advance(0.1); window.__minY = 999; Q.keyDown("Space"); 0`); let minY = 999; for (let i = 0; i < 80; i++) { await ev(`Q.dbg.advance(1/120); ${i * (1/120) >= dur ? 'Q.keyUp("Space");' : ''} 0`); const p = await st(); minY = Math.min(minY, p.y); } await ev('Q.keyUp("Space"); 0'); return (592 - minY).toFixed(1); };
console.log('jump heights tap/short/full', await h(0.02), await h(0.12), await h(0.6));

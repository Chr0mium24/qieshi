// 角色像素特写：多个姿势
await sleep(1200);
const crop = async (name, cx, cy, w = 120, h = 80) => {
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: cx - w, y: cy - h, width: w * 2, height: h * 2, scale: 2.5 } });
  (await import('node:fs')).writeFileSync(`${out}-${name}.png`, Buffer.from(r.result.data, 'base64'));
};
const scr = async () => JSON.parse(await ev('JSON.stringify([ (Q.dbg.G.pl.x - Q.dbg.G.camX)*2, (Q.dbg.G.pl.y - 14 - Q.dbg.G.camY)*2 ])'));
await ev('Q.dbg.G.paused = true; Q.dbg.place(250, 592, 1); Q.dbg.advance(0.3); 0');
let p = await scr(); await crop('idle', p[0], p[1]);
await ev('Q.keyDown("KeyD"); Q.dbg.advance(0.35); 0'); p = await scr(); await crop('run1', p[0], p[1]);
await ev('Q.dbg.advance(0.09); 0'); p = await scr(); await crop('run2', p[0], p[1]);
await ev('Q.keyUp("KeyD"); Q.keyDown("KeyA"); Q.dbg.advance(0.05); 0'); p = await scr(); await crop('skid', p[0], p[1]);
await ev('Q.keyUp("KeyA"); Q.dbg.advance(0.3); Q.keyDown("Space"); Q.dbg.advance(0.12); 0'); p = await scr(); await crop('rise', p[0], p[1]);
await ev('Q.keyUp("Space"); Q.dbg.advance(0.3); 0'); p = await scr(); await crop('fall', p[0], p[1]);
await ev('Q.dbg.advance(0.5); Q.keyDown("ShiftLeft"); Q.dbg.advance(0.12); 0'); p = await scr(); await crop('roll', p[0], p[1]);
await ev('Q.keyUp("ShiftLeft"); Q.dbg.advance(0.5); Q.keyDown("KeyK"); Q.dbg.advance(0.3); 0'); p = await scr(); await crop('aim', p[0], p[1], 200, 90);
// 敌人特写
const ecrop = async (i, name) => { const q = JSON.parse(await ev(`JSON.stringify([(Q.dbg.G.en[${i}].x - Q.dbg.G.camX)*2, (Q.dbg.G.en[${i}].y - 18 - Q.dbg.G.camY)*2])`)); await crop(name, q[0], q[1], 70, 60); };
await ev('Q.keyUp("KeyK"); Q.dbg.G.god = true; Q.dbg.place(700, 592, 1); Q.dbg.advance(0.2); 0');
await ecrop(1, 'brute');
await ev('Q.dbg.place(980, 592, 1); Q.dbg.advance(0.2); 0'); await ecrop(2, 'dasher');
await ev('Q.dbg.place(1100, 272, -1); Q.dbg.G.camX = 600; Q.dbg.G.camY=100; Q.dbg.advance(0.05); 0'); await ecrop(9, 'sniper');
await ev('Q.dbg.place(440, 512, 1); Q.dbg.advance(0.05); 0'); await ecrop(3, 'trooper');

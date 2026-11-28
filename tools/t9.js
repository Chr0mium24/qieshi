await sleep(1200);
await ev('Q.dbg.G.paused = true; Q.dbg.place(560, 592, 1); Q.dbg.advance(0.4); 0');
await shot('n-idle');
await ev('Q.keyDown("KeyD"); Q.dbg.advance(0.3); 0'); await shot('n-run');
await ev('Q.keyUp("KeyD"); Q.keyDown("KeyK"); Q.dbg.advance(0.3); 0'); await shot('n-aim');
console.log(await ev('JSON.stringify([Q.dbg.G.camX, Q.dbg.G.camY, Q.dbg.G.pl.x, Q.dbg.G.pl.y])'));

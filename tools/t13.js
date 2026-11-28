await sleep(1200);
console.log(await ev(`(() => {
  const G = Q.dbg.G, pl = G.pl; G.paused = true;
  Q.dbg.place(250, 592, 1);
  const e = G.en[0]; e.x = 420; e.y = 592; e.state = 'pause'; e.st = 99;
  Q.keyDown('KeyD');
  for (let i = 0; i < 40; i++) G.step(1/120);
  const sp = [], hs = [];
  for (let i = 0; i < 70; i++) {
    if (i === 2 || i === 25 || i === 48) Q.keyDown('KeyJ'); else Q.keyUp('KeyJ');
    const x0 = pl.x; G.step(1/120); sp.push(+((pl.x - x0) * 120).toFixed(1)); hs.push(Q.F.hitstop > 0 ? 1 : 0);
  }
  return JSON.stringify({ speeds: [...new Set(sp)], hitstopSteps: hs.reduce((a,b)=>a+b,0), marksOrDead: [e.marks, e.alive], x: pl.x.toFixed(1) });
})()`));

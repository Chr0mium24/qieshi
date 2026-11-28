await sleep(1500);
await shot('a');
await ev('Q.dbg.G.camX = 380; Q.dbg.G.camY = 120; Q.dbg.G.pl.x = 600; Q.dbg.G.pl.y = 352-144; 0');
await ev('Q.dbg.advance(0.02); 0');
await shot('b');
await ev('Q.dbg.G.camX = 640; Q.dbg.G.camY = 0; Q.dbg.G.pl.x=900; Q.dbg.G.pl.y=192; Q.dbg.advance(0.02); 0');
await shot('c');

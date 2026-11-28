await sleep(2000);
console.log(JSON.stringify(await ev('JSON.stringify({mode: Q.dbg.G.mode, lights: Q.R.nLights, err: document.querySelector("pre") ? document.querySelector("pre").textContent.slice(0,300) : null})')));
await shot('file');

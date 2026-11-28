await sleep(1500);
console.log(await ev(`(() => {
  const A = Q.A, R = Q.R;
  const px = (cv, x, y) => Array.from(cv.getContext('2d').getImageData(x, y, 1, 1).data).join(',');
  return JSON.stringify({
    wallEm: px(A.wall.em.c, 300, 400), wallAlb: px(A.wall.alb.c, 300, 400), wallHt: px(A.wall.ht.c, 300, 400),
    tilesAlb: px(A.tiles.alb.c, 300, 600),
    emi: px(R.emi.c, 300, 200), alb: px(R.alb.c, 300, 200), nrm: px(R.nrm.c, 300, 200), cam: [R.cx, R.cy],
    dims: [A.wall.w, A.wall.h, A.wall.alb.c.width],
  });
})()`));

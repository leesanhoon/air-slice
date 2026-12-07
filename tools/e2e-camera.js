// E2E: camera giả (video ngón trỏ lướt qua lại) -> nhận tay -> chém quả dưa bắt đầu -> chơi -> chụp ảnh
const { chromium } = require('playwright-core');
const CH = process.env.CH;
const URL = process.env.URL || 'http://127.0.0.1:8797/';
const OUT = process.env.OUT || '.';
(async () => {
  const b = await chromium.launch({ executablePath: CH, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${process.env.Y4M}`, '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } }); const IP=process.env.IP;
  await ctx.grantPermissions(['camera'], { origin: new globalThis.URL(URL).origin });
  const pg = await ctx.newPage(); const errs = [], logs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text()); });
  await pg.goto(URL); await pg.waitForFunction(() => window.game && window.game.ready, null, { timeout: 30000 });
  await pg.screenshot({ path: `${OUT}/01-title.png` });
  await pg.click('#btnCam');
  const t0 = Date.now();
  await pg.waitForFunction(() => window.game.S.scene === 'check', null, { timeout: 90000 }); await pg.click('#btnSkip');
  console.log('model ready in', (Date.now() - t0) / 1000, 's');
  await pg.waitForTimeout(1500);
  await pg.screenshot({ path: `${OUT}/02-ready.png` });
  // chờ ngón tay chém trúng quả dưa bắt đầu
  const started = await pg.waitForFunction(() => window.game.S.scene === 'play', null, { timeout: 40000 }).then(() => true).catch(() => false);
  const info = await pg.evaluate(() => ({ scene: game.S.scene, handSeen: game.S.handSeenT, t: game.S.t }));
  console.log('started by hand:', started, JSON.stringify(info));
  if (!started) await pg.evaluate(() => game.S.starter && game.slice(0, game.S.starter.y, innerWidth, game.S.starter.y));
  let shot = 0, maxScore = 0;
  for (let i = 0; i < 40; i++) {
    await pg.waitForTimeout(500);
    const s = await pg.evaluate(() => ({ sc: game.S.score, l: game.S.lives, scene: game.S.scene, n: game.S.fruits.length, p: game.S.pieces.length, fps: 0 }));
    maxScore = Math.max(maxScore, s.sc);
    if ((s.p > 0 && shot < 2) || (i === 12 && shot < 3)) { await pg.screenshot({ path: `${OUT}/03-play-${shot}.png` }); shot++; }
    if (s.scene === 'over') { await pg.waitForTimeout(1500); await pg.screenshot({ path: `${OUT}/04-over.png` }); break; }
  }
  const end = await pg.evaluate(() => ({ score: game.S.score, lives: game.S.lives, scene: game.S.scene }));
  console.log('end', JSON.stringify(end), 'maxScore', maxScore);
  console.log('errors', JSON.stringify(errs), 'console', JSON.stringify(logs.slice(0, 8)));
  await b.close();
})();

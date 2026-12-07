const { chromium } = require('playwright-core');
(async()=>{const b=await chromium.launch({executablePath:process.env.CH,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${process.env.Y4M}`]});
const U=process.env.U||'http://127.0.0.1:8797/';
const ctx=await b.newContext({viewport:{width:1920,height:1080}});await ctx.grantPermissions(['camera'],{origin:new URL(U).origin});const pg=await ctx.newPage();
const errs=[];pg.on('pageerror',e=>errs.push(e.message));
await pg.goto(U+'?delegate=CPU&r='+Date.now());await pg.waitForFunction(()=>window.game&&window.game.ready);await pg.click('#btnCam');
await pg.waitForFunction(()=>window.game.S.scene==='check',null,{timeout:90000});
await pg.waitForTimeout(2500);await pg.screenshot({path:'shots/c1-check.png'});
console.log('msg:',await pg.$eval('#checkMsg',e=>e.textContent));
// đặt các vòng vào chỗ đầu ngón tay đang đứng (video tĩnh) để thử logic giữ tay
for(let k=0;k<3;k++){
  await pg.evaluate(()=>{const s=Object.values(window.game.S.blades)[0];const c=game.S.check;const tg=c.targets[c.i];if(s&&s.last){tg.x=s.last.x;tg.y=s.last.y}});
  await pg.waitForTimeout(1100);
  if(k===0)await pg.screenshot({path:'shots/c2-hold.png'});
  console.log('step',await pg.evaluate(()=>game.S.check&&game.S.check.i));
}
await pg.waitForTimeout(500);await pg.screenshot({path:'shots/c3-done.png'});
await pg.waitForTimeout(1500);console.log('scene',await pg.evaluate(()=>game.S.scene),'errs',errs);
await b.close();})();

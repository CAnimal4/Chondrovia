const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
 for(const url of process.argv.length>2?process.argv.slice(2):['http://127.0.0.1:5173/']){
 const page=await browser.newPage({viewport:{width:960,height:740}});
 const errors=[];
 page.on('console',m=>{if(m.type()==='error'&&/GL_INVALID|THREE|WebGL/.test(m.text()))errors.push(m.text().slice(0,200))});
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.route('**/api/nova',r=>{if(r.request().method()==='POST'){errors.push('unexpected hosted request');return r.abort()}return r.continue()});
 await page.goto(url);
 await page.locator('canvas').waitFor();
 await page.locator('.loading').waitFor({state:'hidden'});
 const capture=async name=>{if(process.env.SCREENSHOTS)await page.screenshot({path:'/private/tmp/chondro-'+name+'.png'})};
 const btn=name=>page.getByRole('button',{name,exact:true}).first().click();
 const ask=async text=>{const input=page.getByLabel('Context command',{exact:true});await input.fill(text);await input.press('Enter');await page.locator('.chat-typing').waitFor({state:'hidden'});console.log(text,await page.locator('.nova-popup .chat-assistant p').last().innerText())};
 await capture('before');
 await page.mouse.dblclick(355,554);
 await capture('pin');
 await page.locator('.surface-pin').waitFor();
 await ask('fracture it here');
 const review=page.locator('.custom-review strong');
 assert.match(await review.innerText(),/Tibia · oblique fracture/);
 await ask('make it a spiral fracture');
 assert.match(await review.innerText(),/spiral/);
 await ask('separate the fragments by 5 mm');
 await btn('Close Nova');
 await capture('spiral');
 await btn('Inspect');await page.waitForTimeout(1050);await capture('detail');await btn('3D');
 await btn('View healthy');await btn('Show changes');
 await btn('Conditions');
 assert.equal(await page.getByLabel('Tibia edit size').inputValue(),'5');
 await btn('Anatomy');
 await page.locator('.motion input').press('End');
 await page.waitForTimeout(1400);
 await capture('bent');
 await page.locator('.motion input').press('Home');
 await btn('Conditions');await btn('Remove');
 assert.equal(await review.count(),0);
 await btn('Nova');
 const sidebar=async text=>{const input=page.getByLabel('Ask Nova',{exact:true});await input.fill(text);await input.press('Enter')};
 for(const [label,phrase,expected] of [
  ['Patellar tendon','partially tear it here','partial tear'],
  ['Femoral cartilage','create a small cartilage defect here','defect'],
  ['Tibial nerve','compress it here','compression'],
  ['Popliteal artery','narrow it here','narrowing'],
  ['ACL','tear it here','partial tear'],
  ['Medial meniscus','tear it here','partial tear'],
  ['Vastus medialis','partially tear it here','partial tear'],
  ['Fibula','make a transverse fracture here','transverse fracture']
 ]){
  await sidebar('isolate '+label);
  await sidebar('bend to 45 degrees');
  await page.waitForTimeout(900);
  const canvas=page.locator('canvas'), box=await canvas.boundingBox();
  // Pick a rendered pixel near the visual center, never a hard-coded vertex.
  const pixels=await canvas.screenshot();
  const pt=await page.evaluate(async png=>{
   const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
   const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
   const {data}=ctx.getImageData(0,0,c.width,c.height);
   let best=Infinity,point=null;
   for(let y=60;y<c.height-70;y++)for(let x=12;x<c.width-60;x++){
    const i=(y*c.width+x)*4;
    if(Math.abs(data[i]-data[0])+Math.abs(data[i+1]-data[1])+Math.abs(data[i+2]-data[2])<75)continue;
    if([8,-8,8*c.width,-8*c.width].some(off=>Math.abs(data[i+off]-data[0])+Math.abs(data[i+off+1]-data[1])+Math.abs(data[i+off+2]-data[2])<50))continue;
    let depth=2;
    for(;depth<28;depth+=2){
      if([4,-4,4*c.width,-4*c.width].some(step=>Math.abs(data[i+step*depth+2]-data[2])<44))break;
    }
    const score=(x-c.width/2)**2+(y-c.height/2)**2-depth*1700;
    if(score<best){best=score;point=[x,y]}
   }
   return point;
  },pixels.toString('base64'));
  assert.ok(pt,label);
  await page.mouse.dblclick(box.x+pt[0]+.5,box.y+pt[1]+.5);
  console.log(label,pt,await page.locator('.popup-heading h2').innerText());
  await capture('active');
  assert.ok((await page.locator('.popup-heading h2').innerText()).includes(label),label);
  await ask(phrase);
  assert.ok((await review.innerText()).includes(expected),label);
  if(label==='Patellar tendon'){await ask('make the tear larger');await ask('undo')}
  await btn('Close Nova');await capture(label.split(' ')[0]);
  await sidebar('clear all injuries');
  assert.equal(await review.count(),0);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS',url);await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

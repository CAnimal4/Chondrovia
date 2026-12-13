const {chromium}=require('playwright'), assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
 for(const url of process.argv.length>2 ? process.argv.slice(2) : ['http://127.0.0.1:5173/']){
 console.log('Checking',url);
 const page=await browser.newPage({viewport:{width:1140,height:800}});
 const errors=[], assets=[], posts=[];
 page.setDefaultTimeout(30000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('.glb'))assets.push(r.status());if(r.request().method()==='POST')posts.push(r.url())});
 let mocked=0;
 await page.route('**/api/nova',route=>{
   if(route.request().method()!=='POST')return route.continue();
   mocked++;
   return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{commands:[{action:'condition',id:'acl',enabled:true}],answer:'Hosted test.'}});
 });
 await page.goto(url);
 await page.locator('canvas').waitFor();
 await page.locator('.loading').waitFor({state:'hidden'});
 const btn=name=>page.getByRole('button',{name,exact:true}).click();
 const ask=async text=>{const input=page.getByLabel('Ask Nova',{exact:true}); await input.fill(text);await input.press('Enter');await page.locator('.chat-typing').waitFor({state:'hidden'});return page.locator('.chat-assistant p').last().innerText()};
 assert.deepEqual(assets,[200,200,200]);
 if(url.startsWith('https'))await page.locator('meter').waitFor();
 await page.mouse.move(410,365);await page.mouse.down();await page.mouse.move(320,390,{steps:5});await page.mouse.up();await page.mouse.wheel(0,-130);
 for(const v of ['Front','Side','Back','3D'])await btn(v);
 await btn('Expand Bones');await page.getByLabel('Fibula',{exact:true}).uncheck();await btn('Show all');
 await btn('Play');await page.waitForFunction(()=>document.querySelector('output').innerText!=='0°');await btn('Pause');
 console.log('Testing Nova');await btn('Nova');
 assert.match(await ask('Please illustrate an ACL tear and explain what it does.'),/Hosted test/);
 assert.equal(mocked,1);
 assert.equal(await page.locator('.review strong').innerText(),'ACL tear');
 await ask('undo');
 assert.match(await ask('What does the ACL do?'),/stability/);
 assert.match(await ask('isolate the fibula'),/only Fibula/);
 assert.equal(await page.locator('.loading').count(),0);
 assert.match(await ask('make it 40% transparent'),/60%/);
 await ask('reset');
 await ask('show a shin fracture');
 assert.equal(await page.locator('.review strong').innerText(),'Tibial fracture');
 await btn('View healthy');await btn('Show changes');
 await ask('undo');assert.equal(await page.locator('.review').count(),0);
 console.log('Testing conditions');await btn('Conditions');
 for(const name of ['ACL tear','PCL tear','Medial meniscus tear','Lateral meniscus tear','Joint effusion','Osteophytes']){
 await btn(name); assert.equal(await page.locator('.review strong').innerText(),name); await btn('Exit inspection');
 }
 await btn('Clear all');assert.equal(await page.locator('.condition input:checked').count(),0);
 await btn('Grade 4 · Severe surface loss');await btn('View healthy');await btn('Exit inspection');
 await btn('Anatomy');await btn('Hide controls');
 console.log('Testing mobile');await page.setViewportSize({width:390,height:790});
 await page.mouse.dblclick(110,645);
 const popup=page.locator('.nova-popup');await popup.waitFor();
 for(let i=0;i<5;i++){await popup.locator('input[aria-label="Context command"]').fill('what does the ACL do?');await popup.locator('input[aria-label="Context command"]').press('Enter')}
 await page.waitForFunction(()=>document.querySelector('.nova-popup').getBoundingClientRect().bottom<=innerHeight);
 assert.ok(await popup.locator('.nova-chat').evaluate(e=>e.scrollHeight>e.clientHeight));
 const h=await popup.locator('.popup-heading').boundingBox();
 await page.mouse.move(h.x+30,h.y+10);await page.mouse.down();await page.mouse.move(75,140,{steps:5});await page.mouse.up();
 assert.ok((await popup.boundingBox()).y<160);
 await btn('Close Nova');await btn('Show controls');await btn('Conditions');await btn('Tibial fracture');await btn('View healthy');await btn('Show changes');
 assert.equal(mocked,1);assert.equal(posts.length,1);assert.deepEqual(errors,[]);
 console.log('PASS',url,assets,await page.locator('.credit-meter').allInnerTexts());await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

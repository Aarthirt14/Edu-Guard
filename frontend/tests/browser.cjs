// Run against a fresh DEMO_MODE backend on :8001 and this frontend on :5501.
// External requests are blocked deliberately: essential workflows must render offline.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  let launch={headless:true};
  if (process.env.CHROMIUM_PACKAGE) {
    const binary=(await import(process.env.CHROMIUM_PACKAGE)).default;
    launch={...launch,executablePath:await binary.executablePath(),args:binary.args};
  }
  const browser=await chromium.launch(launch);
  const output=process.env.BROWSER_ARTIFACTS || '/tmp/eduguard-browser-artifacts';fs.mkdirSync(output,{recursive:true});
  try {
    for (const role of ['admin','counselor','faculty','student']) {
      const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Kolkata',reducedMotion:'reduce'});
      const response=await context.request.post('http://127.0.0.1:8001/api/auth/login',{data:{email:role+'@eduguard.com',password:role+'123',role}});
      assert.equal(response.status(),200); const login=await response.json();
      await context.route('**/*',route => new URL(route.request().url()).hostname==='127.0.0.1' ? route.continue() : route.abort());
      await context.addInitScript(({login})=>{window.EDU_GUARD_API_URL='http://127.0.0.1:8001';localStorage.setItem('eduguard_token',login.access_token);localStorage.setItem('eduguard_user',JSON.stringify({...login.user,source:'backend',token:login.access_token}));},{login});
      const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto('http://127.0.0.1:5501/dashboard.html');
      await page.waitForSelector('.page-section.active .workspace-hero');
      await page.waitForFunction(()=>document.getElementById('roleWorkspace').getAttribute('aria-busy')==='false');
      assert.equal(await page.locator('.workspace-metrics article').count(),4);
      assert.equal(await page.evaluate(()=>typeof Chart),'function');
      if(role!=='student') {
        await page.locator('#workspaceSearch').fill('no-such-student-999');
        assert.match(await page.locator('#workspaceRows').textContent(),/No matching/);
        await page.locator('#workspaceSearch').fill('');
      } else {
        await page.locator('[data-workspace-action="help"]').click();
        assert.equal(await page.evaluate(()=>document.activeElement.id),'studentHelpMessage');
      }
      // Every role's visible navigation is usable and stays within the viewport.
      const pages=await page.locator('.sidebar [data-page]:visible').evaluateAll(nodes=>nodes.map(n=>n.dataset.page));
      for(const target of pages) {
        await page.evaluate(target=>showPage(target),target);
        assert.equal(await page.locator('.page-section.active').getAttribute('id'),'page-'+target);
      }
      await page.evaluate(()=>showPage(roleDefaultPage[getCurrentUser().role]));
      await page.waitForSelector('.workspace-hero');
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:path.join(output,role+'-desktop.png')});
      await page.setViewportSize({width:390,height:844});
      await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth,{},{timeout:5000}).catch(async()=>{console.log(await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth&&el.getBoundingClientRect().width>0).map(el=>({tag:el.tagName,cls:el.className,width:el.getBoundingClientRect().width})).slice(0,20)));throw Error(role+' mobile overflow')});
      await page.locator('#mobileToggle').click();
      assert.equal(await page.locator('#sidebar').evaluate(el=>el.classList.contains('open')),true);
      await page.locator('#sidebarClose').click();
      assert.equal(await page.locator('#sidebar').evaluate(el=>el.classList.contains('open')),false);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:path.join(output,role+'-mobile.png')});
      await page.route('**/api/workspace/',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'Test service unavailable'})}));
      await page.evaluate(()=>refreshWorkspace());
      assert.match(await page.locator('#roleWorkspace').textContent(),/Workspace could not load/);
      await page.unroute('**/api/workspace/');
      await page.getByRole('button',{name:'Try again'}).click();
      await page.waitForSelector('.workspace-hero');
      assert.deepEqual(errors,[],role+' page errors');
      console.log(role+': real login, live data, navigation, mobile, search/help, failure and retry passed');
      await context.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});

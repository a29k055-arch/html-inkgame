// Run against tools/serve-preview.cjs with Playwright and its browsers installed.
const assert=require('node:assert/strict');
const {chromium,firefox,webkit}=require('playwright');
const engines={chromium,firefox,webkit};
const origin='http://127.0.0.1:41791';

async function exercise(browser,width,height,touch){
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce',locale:'zh-CN'});
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/v6.html');
    const cover=page.frameLocator('#v6-opening');
    await cover.locator('#grindBtn').waitFor();
    await cover.locator('#loading').waitFor({state:'hidden',timeout:90000});
    await cover.locator('#albumBtn').click();
    await cover.locator('#gallery-works button').last().click();
    await cover.locator('#gallery-back').click();
    await cover.locator('#gallery-home').click();
    await cover.locator('#grindBtn').click();
    await page.locator('#slips [data-kind=trial]').waitFor();
    assert.equal(await page.locator('#slips [data-kind=level][data-locked=false]').count(),18);
    await page.locator('#slips [data-kind=level]').last().click();
    await page.locator('#back-cover').click();
    await page.locator('#catalog-preview').waitFor({state:'hidden'});
    await page.locator('#slips [data-kind=trial]').click();
    await page.locator('#start').click();
    await page.locator('#pond-objective').waitFor({timeout:30000});
    const timing=await page.evaluate(async()=>{
      const intervals=[];
      let previous=await new Promise(requestAnimationFrame);
      for(let i=0;i<96;i++){
        const now=await new Promise(requestAnimationFrame);
        if(i>=24)intervals.push(now-previous);
        previous=now;
      }
      intervals.sort((a,b)=>a-b);
      return {p95:intervals[Math.ceil(intervals.length*.95)-1],over50ms:intervals.filter(v=>v>50).length,
        quality:window.bokuMetrics?.quality,backend:window.bokuMetrics?.backend};
    });
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({browser:browser.version(),width,height,touch,...timing}));
  }finally{await context.close();}
}

async function main(){
  const names=process.argv.slice(2);
  for(const name of names.length?names:Object.keys(engines)){
    const browser=await engines[name].launch({headless:true,chromiumSandbox:true,
      proxy:{server:'http://127.0.0.1:9',bypass:'127.0.0.1,localhost'},
      firefoxUserPrefs:{'toolkit.telemetry.enabled':false,'datareporting.healthreport.uploadEnabled':false,
        'datareporting.policy.dataSubmissionEnabled':false,'app.normandy.enabled':false,'app.update.auto':false}});
    try{
      for(const device of [[390,844,true],[412,915,true],[1280,800,false]])await exercise(browser,...device);
    }finally{await browser.close();}
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});

import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const browser=await chromium.launch();
const context=await browser.newContext({baseURL:'http://127.0.0.1:3001'});
try{
 const response=await context.request.post('/api/auth/login',{data:{email:'bep@mealprep.vn',password:'Mealprep123!'}});
 if(!response.ok())throw new Error('QA sign-in failed');
 const page=await context.newPage();await mkdir('qa/operations',{recursive:true});
 for(const width of [1440,390])for(const [id,url] of [['overview','/kitchen'],['inventory','/kitchen/ingredients'],['menu','/kitchen/recipes'],['orders','/kitchen/orders'],['prep','/kitchen/prep']]){
  await page.setViewportSize({width,height:1000});await page.goto(url);await page.locator('h1').click();await page.screenshot({path:`qa/operations/final-${id}-${width}.png`});
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Overflow '+url+' '+width);
  if(id==='prep'){
   const ticket=page.locator('.prep-ticket').filter({has:page.locator('.prep-checks input:not([disabled])')}).first();
   if(await ticket.count())await ticket.screenshot({path:`qa/operations/final-kit-${width}.png`});
  }
  if(id==='menu')await page.locator('.meal-review-panel').screenshot({path:`qa/operations/final-meal-panel-${width}.png`});
 }
 console.log('Captured actual QA routes at 1440/390; no viewport overflow.');
}finally{await context.close();await browser.close();}

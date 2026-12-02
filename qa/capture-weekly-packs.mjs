import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
const dir='.impeccable/review/weekly-packs';await mkdir(dir,{recursive:true});
const browser=await chromium.launch();const page=await browser.newPage();
const metrics=[];
for(const width of [1440,360]){
 await page.setViewportSize({width,height:width===360?800:900});
 for(const [name,path] of [['list','/weekly-packs'],['detail','/weekly-packs/everyday-balance']]){
  await page.goto('http://127.0.0.1:3000'+path);await page.evaluate(()=>document.fonts.ready);await page.locator('.wp-styles').waitFor();
  await page.evaluate(async()=>{await Promise.all([...document.querySelectorAll('.wp-styles img')].map(img=>{img.loading='eager';return img.decode().catch(()=>{});}));});
  await page.screenshot({path:`${dir}/${name}-${width}.png`,fullPage:true});
  metrics.push({name,width,...await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,images:[...document.querySelectorAll('.wp-styles img')].every(i=>i.complete&&i.naturalWidth>0)}))});
 }
}
await page.getByRole('button',{name:'3 ngày',exact:true}).click();
await page.getByRole('button',{name:'Thêm vào giỏ',exact:true}).click();
await page.screenshot({path:`${dir}/saved-360.png`,fullPage:true});
await writeFile(`${dir}/metrics.json`,JSON.stringify(metrics,null,2));console.log(JSON.stringify(metrics));await browser.close();

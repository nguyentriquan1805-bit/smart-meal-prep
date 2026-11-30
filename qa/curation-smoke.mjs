import {chromium} from '@playwright/test';import {mkdir,writeFile}from'node:fs/promises';
const browser=await chromium.launch();const page=await browser.newPage();
const base='http://127.0.0.1:3000';
const login=await page.request.post(base+'/api/auth/login',{headers:{Origin:base},data:{email:'bep@mealprep.vn',password:'Mealprep123!'}});
console.log('Kitchen sign-in:',login.status());if(!login.ok())throw new Error('Không đăng nhập được tài khoản bếp thử.');
await page.goto(base+'/kitchen/recipes');await page.getByRole('heading',{name:'Bếp chọn món và biên soạn gói tuần',exact:true}).waitFor();
await mkdir('.impeccable/review/curation',{recursive:true});
for(const width of[1440,390]){await page.setViewportSize({width,height:900});await page.screenshot({path:'.impeccable/review/curation/empty-'+width+'.png',fullPage:true});}
const result={heading:await page.locator('.curation-workspace h2').first().innerText(),libraryEmpty:await page.getByRole('heading',{name:'Thư viện đang trống'}).isVisible(),overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)};
await page.getByRole('button',{name:'42 món của tuần',exact:true}).click();await page.screenshot({path:'.impeccable/review/curation/selected-empty-390.png',fullPage:true});
await page.getByRole('button',{name:'Tạo gói đồ ăn',exact:true}).click();await page.screenshot({path:'.impeccable/review/curation/package-empty-390.png',fullPage:true});
await page.getByRole('button',{name:'Nhập Excel',exact:true}).click();await page.screenshot({path:'.impeccable/review/curation/import-390.png',fullPage:true});
await page.request.post(base+'/api/auth/logout',{headers:{Origin:base},data:{}});
await page.goto(base+'/weekly-packs');result.publicEmpty=await page.getByRole('heading',{name:'Bếp đang chuẩn bị thực đơn tuần mới'}).isVisible();await page.screenshot({path:'.impeccable/review/curation/public-empty-390.png',fullPage:true});
await writeFile('.impeccable/review/curation/metrics.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));await browser.close();

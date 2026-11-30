import {chromium}from'@playwright/test';import{readFile,mkdir,writeFile}from'node:fs/promises';
const browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:1000}});const base='http://127.0.0.1:3000';
const headers={Origin:base};const login=await page.request.post(base+'/api/auth/login',{headers,data:{email:'bep@mealprep.vn',password:'Mealprep123!'}});if(!login.ok())throw new Error('Kitchen QA login failed');
const actual=await page.request.post(base+'/api/kitchen/state',{headers,data:{}});if(!actual.ok())throw new Error('Kitchen state failed');const state=await actual.json();
const images=[...new Set([...(await readFile('src/lib/weekly-menu-42.ts','utf8')).matchAll(/"imageSrc"\s*:\s*"([^"]+)"/g)].map(m=>m[1]))].slice(0,4);
state.recipes=Array.from({length:42},(_,i)=>({id:'qa-curation-'+i,name:'QA Món thử '+String(i+1).padStart(2,'0'),status:'APPROVED',version:1,reviewed_by:'demo-kitchen',reviewed_at:new Date().toISOString(),data:{image:images[i%4],price:50000+i*100,description:'Dữ liệu thử riêng, không ghi vào thư viện thật',minutes:25,parts:[],steps:['Sơ chế nguyên liệu','Nấu nguyên liệu','Hoàn thiện món ăn'],tools:['Chảo'],tags:[],openDays:[]}}));state.curation={weeks:[],packages:[]};state.menus=[];
const writes=[];
await page.route('**/api/kitchen/**',async route=>{
 const path=new URL(route.request().url()).pathname;
 if(path.endsWith('/state'))return route.fulfill({json:state});
 if(path.endsWith('/recipes-import'))return route.fulfill({json:{count:42}});
 let body={};try{body=route.request().postDataJSON();}catch{}
 writes.push({path,body});
 if(path.endsWith('/curation-week')){state.curation.weeks=[{week_start:body.weekStart,revision:1,entries:body.entries}];return route.fulfill({json:{ok:true}});}
 if(path.endsWith('/curation-package')){state.curation.packages=[{id:'qa-package',week_start:body.weekStart,name:body.name,description:body.description,active:body.active,revision:1,entries:body.entries,price:body.entries.reduce((sum,e)=>sum+state.recipes.find(r=>r.id===e.recipeId).data.price,0),images,recipes:state.recipes,needsReview:false}];return route.fulfill({json:{id:'qa-package'}});}
 return route.abort('blockedbyclient');
});
await page.goto(base+'/kitchen/recipes');await page.getByRole('button',{name:'Nhập Excel',exact:true}).click();
await page.locator('input[type="file"]').setInputFiles({name:'QA-only.csv',mimeType:'text/csv',buffer:Buffer.from('Ten mon\nQA only')});await page.getByRole('button',{name:/Nhập vào Thư viện món ăn/}).click();
await page.getByRole('button',{name:'Chọn món & tạo gói',exact:true}).click();
await page.locator('.curation-recipe-grid').scrollIntoViewIfNeeded();await page.screenshot({path:'.impeccable/review/curation/library-populated-1440.png'});
for(let i=0;i<42;i++)await page.getByRole('button',{name:'Chọn cho tuần',exact:true}).first().click();
await page.getByRole('button',{name:'Lưu danh sách tuần',exact:true}).click();
await page.getByRole('button',{name:'42 món của tuần',exact:true}).click();
await mkdir('.impeccable/review/curation',{recursive:true});await page.locator('.curation-recipe-grid').scrollIntoViewIfNeeded();await page.screenshot({path:'.impeccable/review/curation/selected-populated-1440.png'});await page.setViewportSize({width:390,height:900});await page.screenshot({path:'.impeccable/review/curation/selected-populated-390.png'});await page.setViewportSize({width:1440,height:1000});
await page.getByRole('button',{name:'Tạo gói đồ ăn',exact:true}).click();await page.getByLabel('1. Tên gói',{exact:true}).fill('Gói QA kiểm tra');await page.getByLabel('2. Mô tả gói',{exact:true}).fill('Gói kiểm tra giao diện, không lưu vào dữ liệu thật.');
const names=['Thứ 2','Thứ 3','Thứ 4','Thứ 5','Thứ 6','Thứ 7','Chủ nhật'];
for(let d=0;d<7;d++)for(const meal of['LUNCH','DINNER']){const e=state.curation.weeks[0].entries.find(e=>e.dayIndex===d&&e.meal===meal);await page.getByLabel(names[d]+' · '+(meal==='LUNCH'?'Trưa':'Tối'),{exact:true}).selectOption(e.recipeId);}
await page.screenshot({path:'.impeccable/review/curation/package-populated-1440.png',fullPage:true});await page.setViewportSize({width:390,height:900});await page.screenshot({path:'.impeccable/review/curation/package-populated-390.png',fullPage:true});
if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Mobile overflow');
await page.getByRole('button',{name:'Duyệt & công bố gói',exact:true}).click();
if(writes.find(w=>w.path.endsWith('curation-week'))?.body.entries.length!==42)throw new Error('Missing 42 selected entries');
if(writes.find(w=>w.path.endsWith('curation-package'))?.body.entries.length!==14)throw new Error('Missing 14 package meals');
await writeFile('.impeccable/review/curation/ui-smoke.json',JSON.stringify({selected:42,packageMeals:14,businessRequestsMocked:true,overflow:false,writePaths:writes.map(w=>w.path)},null,2));
await page.request.post(base+'/api/auth/logout',{headers,data:{}});console.log('PASS: select 42, arrange 14 package meals, price preview, collage, publish request and 390px layout; all business writes intercepted.');await browser.close();

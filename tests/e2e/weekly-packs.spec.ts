import {test,expect} from '@playwright/test';
test('Weekly catalog displays staff packages or its truthful waiting state, without static demo packages',async({page})=>{
 await page.goto('/weekly-packs');
 await expect(page.getByRole('heading',{name:'Gói ăn theo tuần',exact:true})).toBeVisible();
 await expect(page.locator('a[href="/weekly-packs/everyday-balance"]')).toHaveCount(0);
 const cards=page.locator('.wp-card');
 if(await cards.count()){
  const name=await cards.first().getByRole('heading').innerText();
  await cards.first().click();await expect(page.getByRole('heading',{level:1,name,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Thêm vào giỏ',exact:true})).toBeVisible();
 }else await expect(page.getByRole('heading',{name:'Bếp đang chuẩn bị thực đơn tuần mới',exact:true})).toBeVisible();
});
test('Customer menu follows live kitchen offers rather than the old hardcoded 42-dish catalog',async({page})=>{
 await page.setViewportSize({width:390,height:900});await page.goto('/meal-kits');
 await expect(page.getByRole('heading',{name:'Thực đơn của bếp',exact:true})).toBeVisible();
 await expect(page.locator('.ap-wm-page')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

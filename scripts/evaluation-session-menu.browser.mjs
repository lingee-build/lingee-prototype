import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const base=process.env.PROTOTYPE_URL || 'http://127.0.0.1:5197/lingee-prototype'
const out=process.env.PARITY_OUTPUT || process.cwd()+'/outputs/evaluation-title-menu-20261207'
await fs.mkdir(out,{recursive:true});await fs.rm(out+'/result.json',{force:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const context=await browser.newContext({viewport:{width:1560,height:990},permissions:['clipboard-read','clipboard-write']})
const page=await context.newPage();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message))
try {
 await page.goto(base+'/dev/skill/sale-order-management-eval-demo/evaluation?tab=reports')
 await page.locator('input[type=password],.eval-session-menu-trigger').first().waitFor()
 if(await page.locator('input[type=password]').count()){await page.locator('form input').first().fill('zhangle');await page.locator('input[type=password]').fill('kingdee');await page.locator('form button').last().click()}
 const menu=page.getByRole('button',{name:'评测会话菜单',exact:true});await menu.waitFor();assert.equal(await page.getByRole('button',{name:'新建评测会话',exact:true}).count(),0)
 const title=await page.locator('.eval-native-session h1').boundingBox(),button=await menu.boundingBox();assert.ok(button.x-title.x-title.width<16 && button.x>=title.x+title.width)
 await menu.click();assert.deepEqual(await page.getByRole('menuitem').allTextContents(),['新建会话','重命名会话','复制会话 ID','复制为 Markdown','导出诊断日志']);await page.waitForTimeout(200);await page.screenshot({path:out+'/01-title-menu.png'})
 await page.keyboard.press('Escape');await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='评测会话菜单')
 await menu.click();await page.getByRole('menuitem',{name:'复制会话 ID',exact:true}).click();await page.waitForFunction(()=>!!new URL(location.href).searchParams.get('conversation'));const first=new URL(page.url()).searchParams.get('conversation');await page.waitForFunction(id=>navigator.clipboard.readText().then(value=>value===id),first)
 await menu.click();await page.getByRole('menuitem',{name:'重命名会话',exact:true}).click();await page.getByRole('dialog').locator('input').fill('销售订单评测 · 菜单验证');await page.getByRole('dialog').locator('input').press('Enter');await page.waitForFunction(()=>document.querySelector('.eval-native-session h1')?.textContent==='销售订单评测 · 菜单验证');await page.screenshot({path:out+'/02-renamed-session.png'})
 await menu.click();await page.getByRole('menuitem',{name:'复制为 Markdown',exact:true}).click();await page.waitForFunction(()=>navigator.clipboard.readText().then(value=>value.startsWith('# 销售订单评测 · 菜单验证')))
 await menu.click();const waiting=page.waitForEvent('download');await page.getByRole('menuitem',{name:'导出诊断日志',exact:true}).click();await(await waiting).saveAs(out+'/diagnostic.zip');const zip=await JSZip.loadAsync(await fs.readFile(out+'/diagnostic.zip'));assert.equal(JSON.parse(await zip.file('diagnostic.json').async('string')).sessionId,first);assert.match(await zip.file('conversation.md').async('string'),/销售订单评测/)
 await menu.click();await page.getByRole('menuitem',{name:'新建会话',exact:true}).click();await page.waitForFunction(id=>new URL(location.href).searchParams.get('conversation')!==id,first);assert.equal(await page.getByRole('button',{name:/查看报告 ER-/}).count(),2);await page.screenshot({path:out+'/03-new-session.png'});assert.deepEqual(errors,[])
 await fs.writeFile(out+'/result.json',JSON.stringify({base,checks:['标题旁菜单定位','五项操作及分组','Escape恢复焦点','复制真实会话ID','重命名同步标题','复制Markdown','诊断ZIP','新建会话保留两份报告'],pageErrors:errors},null,2))
}finally{await browser.close()}

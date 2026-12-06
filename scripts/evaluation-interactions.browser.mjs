// 隔离验证评测控件的指针、键盘和拖动行为；可用于本地和 Pages。
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const base=process.env.PROTOTYPE_URL || 'http://127.0.0.1:5196'
const output=process.env.PARITY_OUTPUT || process.cwd()+'/outputs/evaluation-interactions-20261206'
await fs.mkdir(output,{recursive:true});await fs.rm(output+'/result.json',{force:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({viewport:{width:1560,height:990},timezoneId:'Asia/Shanghai'})
page.setDefaultTimeout(15000)
const errors=[];page.on('pageerror',e=>errors.push(e.message))
try {
 await page.goto(base+'/dev/skill/sale-order-management-eval-demo/evaluation')
 await page.locator('input[type=password],.eval-case-toggle').first().waitFor()
 if(await page.locator('input[type=password]').count()){await page.locator('form input').first().fill('zhangle');await page.locator('input[type=password]').fill('kingdee');await page.locator('form button').last().click()}
 await page.locator('.eval-case-toggle').waitFor()
 const help=page.getByRole('button',{name:'导入的用例保存在哪里？',exact:true})
 await help.hover();await page.locator('.eval-action-help').waitFor();assert.match(await page.locator('.eval-action-help').innerText(),/evals\/.*通过 Git/s)
 await page.screenshot({path:output+'/01-import-help.png'})
 await page.mouse.move(10,10);await page.locator('.eval-action-help').waitFor({state:'hidden'})
 await help.focus();await page.locator('.eval-action-help').waitFor();await page.keyboard.press('Escape');await page.locator('.eval-action-help').waitFor({state:'hidden'})
 await page.getByRole('button',{name:'导入用例',exact:true}).click();await page.getByRole('button',{name:'返回用例列表',exact:true}).click()
 await page.getByRole('button',{name:'编辑',exact:true}).click()
 await page.locator('.eval-turn-grip').waitFor();assert.equal(await page.locator('.eval-turn-grip').getAttribute('aria-disabled'),'true');assert.equal(await page.locator('.eval-build-panel').evaluate(e=>e.scrollTop),0);await page.screenshot({path:output+'/02-single-turn-handle.png'})
 await page.getByRole('button',{name:'添加一轮对话',exact:true}).click();await page.locator('.eval-user-input').nth(1).fill('第二轮拖动验证')
 const first=await page.locator('.eval-user-input').first().inputValue()
 await page.getByRole('button',{name:'上移',exact:true}).nth(1).click();assert.equal(await page.locator('.eval-user-input').first().inputValue(),'第二轮拖动验证')
 const grip=await page.locator('.eval-turn-grip').first().boundingBox(),target=await page.locator('[data-turn-index]').nth(1).boundingBox()
 await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);await page.mouse.down();await page.mouse.move(target.x+target.width/2,target.y+target.height,{steps:10});await page.locator('.eval-turn-drag-preview').waitFor();await page.screenshot({path:output+'/03-turn-drag.png'});await page.mouse.up();assert.equal(await page.locator('.eval-user-input').first().inputValue(),first)
 await page.getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'放弃修改',exact:true}).click()
 await page.getByRole('tab',{name:/评测报告/}).click()
 const more=page.getByRole('button',{name:'更多 ER-20261114-203710',exact:true});await more.waitFor();assert.equal((await more.innerText()).trim(),'更多')
 await more.click();const unsuccessful=page.getByRole('menuitem',{name:'重跑未通过用例（0）',exact:true});await unsuccessful.waitFor();await page.waitForTimeout(250);assert.equal(await unsuccessful.getAttribute('aria-disabled'),'true');await page.screenshot({path:output+'/04-report-more.png'})
 await page.keyboard.press('Escape');await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='更多 ER-20261114-203710')
 await more.click();await page.getByRole('menuitem',{name:'重新运行全部（1）',exact:true}).click();await page.locator('.eval-run-dialog').waitFor();assert.equal(await page.locator('.eval-run-locked-value').count()>0,true);await page.keyboard.press('Escape')
 await more.click();await page.getByRole('menuitem',{name:'删除',exact:true}).click();await page.getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'查看报告 ER-20261114-203710',exact:true}).click()
 const archiveHelp=page.getByRole('button',{name:'归档报告有什么用？',exact:true});await archiveHelp.hover();await page.locator('.eval-action-help').waitFor();assert.match(await page.locator('.eval-action-help').innerText(),/评分标准.*附件.*产物/s);await page.screenshot({path:output+'/05-archive-help.png'});await page.mouse.move(10,10);await page.keyboard.press('Escape')
 await page.getByRole('button',{name:'返回报告列表',exact:true}).click();await more.waitFor();assert.equal(await page.getByRole('button',{name:/查看报告 ER-/}).count(),2)
 assert.deepEqual(errors,[]);await fs.writeFile(output+'/result.json',JSON.stringify({base,viewport:{width:1560,height:990},checks:['导入说明悬停及键盘关闭','导入返回','单轮可见禁用拖动柄','多轮拖动和上下移','放弃编辑','报告更多菜单及焦点恢复','重跑未通过禁用状态','重新运行锁定配置','删除取消保留报告','归档说明'],pageErrors:errors},null,2))
} finally {await browser.close()}

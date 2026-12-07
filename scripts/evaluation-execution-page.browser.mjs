import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const base=process.env.PROTOTYPE_URL||'http://127.0.0.1:5198/lingee-prototype',out=process.env.PARITY_OUTPUT||process.cwd()+'/outputs/evaluation-execution-page-20261207'
await fs.mkdir(out,{recursive:true});await fs.rm(out+'/result.json',{force:true})
const browser=await chromium.launch({channel:'chrome',headless:true});const p=await browser.newPage({viewport:{width:1560,height:990}});p.setDefaultTimeout(15000);const errors=[];p.on('pageerror',e=>errors.push(e.message))
try{
 await p.goto(base+'/dev/skill/sale-order-management-eval-demo/evaluation?tab=reports');await p.locator('input[type=password],.eval-report-card').first().waitFor();if(await p.locator('input[type=password]').count()){await p.locator('form input').first().fill('zhangle');await p.locator('input[type=password]').fill('kingdee');await p.locator('form button').last().click()}
 const checks=[]
 for(const [code,score,amount]of [['ER-20261114-203105',91,'5.00'],['ER-20261114-203710',100,'4.00']]){
  await p.getByRole('button',{name:'查看报告 '+code,exact:true}).click();const report=p.frameLocator('.eval-report-frame');await report.getByRole('button',{name:'查看会话',exact:true}).click();await p.waitForURL(/\/p\/workspace\/session\//);const back=p.getByRole('button',{name:'返回评测报告',exact:true});await back.waitFor();const title=p.locator('[data-slot=session-title-child]');assert.match(await title.innerText(),new RegExp(code));const b=await back.boundingBox(),t=await title.boundingBox();assert.ok(b.y>t.y&&b.x<t.x+60);assert.equal(await p.getByText('工具与澄清记录',{exact:true}).count(),0);assert.equal(await p.locator('[data-component=prompt-input], [contenteditable=true]').count()>0,true)
  const reply=p.locator('[data-component=text-part]').last();assert.match(await reply.innerText(),new RegExp('绿茶含税金额：'+amount));assert.equal(await reply.locator('br').count(),2);await p.screenshot({path:out+`/session-${score}.png`})
  await p.locator('.turn-process-collapsible > button').click();await p.locator('[data-component=tool-stage-group-trigger]').click();await p.locator('[data-tool-kind=mcp] > [data-slot=collapsible-trigger]').last().click();await p.getByText('amountandtax',{exact:false}).first().waitFor();await p.waitForTimeout(500);await p.screenshot({path:out+`/tools-${score}.png`})
  await p.reload();await back.waitFor();assert.match(await title.innerText(),new RegExp(code));await reply.waitFor();assert.match(await reply.innerText(),/绿茶数量/);assert.equal(await reply.locator('br').count(),2)
  await back.click();await report.getByRole('button',{name:'查看会话',exact:true}).waitFor();assert.equal(new URL(p.url()).searchParams.get('run'),`sales-demo-er-20261114-${score===91?'203105':'203710'}`);await p.screenshot({path:out+`/return-${score}.png`});checks.push({score,ordinarySession:true,backBelowTitle:true,toolsInTimeline:true,replyLineBreaks:3,reloadPassed:true,returned:true});await p.getByRole('button',{name:'返回报告列表',exact:true}).click()
 }
 assert.deepEqual(errors,[]);await fs.writeFile(out+'/result.json',JSON.stringify({base,checks,pageErrors:errors},null,2))
}finally{await browser.close()}

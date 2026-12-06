// 在现有 Vite 服务上验证；不启动、停止或重启服务。Build 对照入口使用同一销售演示 fixture。
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const P=process.cwd(),B=process.env.BUILD_REPO || P+'/../../lingee_build_eval_std_ws_new/lingee-build',out=(process.env.PARITY_OUTPUT || P+'/outputs/build-parity-20261204')+'/round-'+(process.env.PARITY_ROUND||'1');await fs.mkdir(out,{recursive:true});await fs.rm(out+'/result.json',{force:true});
if(process.env.PARITY_REFERENCE_ONLY !== '1' && process.env.PROTOTYPE_ONLY !== '1') {
const auditRoot=B+'/packages/kcode-web/e2e/test-results/evaluation-audit';
await fs.mkdir(auditRoot,{recursive:true});
try { await fs.access(auditRoot+'/demo-sales.html') } catch {
  await fs.writeFile(auditRoot+'/demo-sales.html','<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module" src="./demo-sales.tsx"></script></body></html>');
  await fs.writeFile(auditRoot+'/demo-sales.tsx',`
import {DevEnvProvider} from "@/context/dev-env";
import {ThemeProvider} from "@kcode/ui/theme/context";
import '@kcode/ui/styles';import {render} from 'solid-js/web';import {Router,Route} from '@solidjs/router';
import {DialogProvider} from '@kcode/ui/context/dialog';import {MarkedProvider} from '@kcode/ui/context/marked';
import EvaluationPage from "@/pages/evaluation";import "@/index.css";
import theme from ${JSON.stringify(B+"/packages/kcode-ui/src/theme/themes/nova.json")};import {resolveThemeVariant,themeToCss} from ${JSON.stringify(B+"/packages/kcode-ui/src/theme/resolve.ts")};
const style=document.createElement('style');style.textContent=':root{color-scheme:light;'+themeToCss(resolveThemeVariant(theme.light,false))+'}';document.head.append(style);
render(()=><ThemeProvider><DevEnvProvider><MarkedProvider><DialogProvider><Router><Route path="*" component={()=><main style={{'min-height':'100vh',background:'var(--background-base)',color:'var(--text-base)'}}><EvaluationPage target={{kind:'skill',id:'sale-order-management-eval-demo'}} sessionId="fixture-session" embedded={new URLSearchParams(location.search).has("overview")}/></main>}/></Router></DialogProvider></MarkedProvider></DevEnvProvider></ThemeProvider>,document.getElementById('root'));
`);
}
}
const fixture=JSON.parse(await fs.readFile(P+'/src/mock/evaluation/sales-demo.json','utf8'));
const reports=fixture.runs.map(r=>({...r.buildReport,id:r.id,sourceRunId:r.sourceRunId,cases:r.buildReport.cases.map((c,i)=>({...c,caseId:fixture.cases[i].id,version:'V1',recoverableQuality:false,content:{...c.content,criteria:undefined}}))}));
const cases=fixture.cases.map((c,i)=>({id:c.id,code:c.code,revision:1,version:'V1',content:reports[0].cases[i].templateContent??reports[0].cases[i].content}));
const models=fixture.runs.flatMap(r=>[r.models.execution,r.models.judging]).map(m=>({configId:m.id,name:m.name,modelId:m.id,providerId:m.provider})).filter((m,i,a)=>a.findIndex(x=>x.configId===m.configId)===i);
models.push({configId:'lg:fast',name:'快速',providerId:'kingdee-maas',modelId:'lg:fast'});
const browser=await chromium.launch({channel:'chrome',headless:true});const context=await browser.newContext({viewport:{width:1560,height:990},timezoneId:'Asia/Shanghai'});const proto=await context.newPage(),build=await context.newPage();proto.setDefaultTimeout(8000);build.setDefaultTimeout(8000);
const failures=[];for(const [name,page] of [['proto',proto],['build',build]]){page.on('pageerror',e=>{failures.push(name+': '+e.message);console.log(name,'ERROR',e.message)});page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('request')||m.text().startsWith('command'))console.log(name,'CONSOLE',m.text().slice(0,300))});}
await proto.goto((process.env.PROTOTYPE_URL || 'http://127.0.0.1:5196')+'/dev/skill/sale-order-management-eval-demo/evaluation');await proto.waitForTimeout(600);if(await proto.locator('input[type=password]').count()){await proto.locator('form input').first().fill('zhangle');await proto.locator('input[type=password]').fill('kingdee');await proto.locator('form button').last().click()};await proto.locator('.eval-case-toggle').waitFor();
if ((process.env.PARITY_REFERENCE_ONLY === '1' || process.env.PROTOTYPE_ONLY === '1')) {
  const work=await proto.locator('.eval-workbench').boundingBox(),pane=await proto.locator('.eval-build-panel').boundingBox(),separator=await proto.locator('.eval-splitter').boundingBox();
  if (Math.abs(pane.width-610)>0.1) {
    await proto.mouse.move(separator.x+separator.width/2,separator.y+100);await proto.mouse.down();
    await proto.mouse.move(work.x+600+pane.width-610,separator.y+100);await proto.mouse.up();
  }
}
const rect=await proto.locator('.eval-build-panel').boundingBox();
await build.route('**/src/context/sdk.tsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useSDK=()=>({directory:'/fixture',url:'http://127.0.0.1:4196',client:{}});export const SDKProvider=p=>p.children;`}));
await build.route('**/src/context/local.tsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useLocal=()=>({model:{list:()=>${JSON.stringify(models.map(m=>({...m,id:m.modelId,name:m.name,lingeeModelId:m.configId,provider:{id:m.providerId,name:m.providerId}})))},visible:()=>true,current:()=>(${JSON.stringify({lingeeModelId:models[0].configId})})}});export const LocalProvider=p=>p.children;`}));
await build.route('**/src/context/platform.tsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const usePlatform=()=>({fetch:window.fetch,platform:'web'});export const PlatformProvider=p=>p.children;`}));
await build.route('**/src/pages/evaluation-target-name.ts*',r=>r.fulfill({contentType:'application/javascript',body:`export const useEvaluationTargetName=()=>({targetName:()=> '销售订单管理（评测演示）',targetCode:()=> 'sale-order-management-eval-demo',resolvedTargetName:()=> '销售订单管理（评测演示）'});`}));
await build.route('**/src/context/language.tsx*',async r=>{const zh=await fs.readFile(B+'/packages/kcode-web/src/i18n/zh.ts','utf8');await r.fulfill({contentType:'application/javascript',body:`import {dict} from '/src/i18n/zh.ts';export const useLanguage=()=>({locale:()=> 'zh',intl:()=> 'zh-CN',t:(k,args={})=>{let v=dict[k]??k;for(const [key,val] of Object.entries(args))v=v.split('{{'+key+'}}').join(val).split('{'+key+'}').join(val);return v}});export const LanguageProvider=p=>p.children;`})});
await build.route('**/src/pages/evaluation-api.ts*',r=>r.fulfill({contentType:'application/javascript',body:`const reports=${JSON.stringify(reports)},cases=${JSON.stringify(cases)},models=${JSON.stringify(models)};export class EvaluationRequestError extends Error{};export const useEvaluationApi=()=>({transport:'http',command:async(t,c,v)=>{console.log('command',c);return c==='case.list'?cases:c==='report.archive.list'?[]:c==='repair.eligibility'?{disabledReason:'无可修复问题'}:{}},request:async(r,b)=>{console.log('request',r);return r.startsWith('/models')?models:r.includes('case-session')?{}:r.includes('mcp-sources')?{sources:[{name:'sit_test',provider:'kingdee',toolCount:5},{name:'xkmcp_test',provider:'kingdee',toolCount:5}]}:{}},reportList:async()=>({entries:reports.map(r=>({id:r.id,version:'1'})),changed:reports}),reportDetail:async(t,id)=>reports.find(r=>r.id===id),refreshBilling:async()=>{},compareRetest:async()=>({source:{id:reports[1].id,code:reports[1].code,revision:reports[1].revision},objectChanged:true,reasons:[],rows:[{id:cases[0].id,code:cases[0].code,name:cases[0].content.name,changed:false,source:{outcome:'pass',score:91,index:0,findings:[],turns:[]},current:{outcome:'pass',score:100,index:0,findings:[],turns:[]},delta:9}]})});`}));
if(process.env.PARITY_REFERENCE_ONLY !== '1' && process.env.PROTOTYPE_ONLY !== '1') {
await build.goto((process.env.BUILD_COMPARE_URL || 'http://127.0.0.1:3102')+'/e2e/test-results/evaluation-audit/demo-sales.html');await build.waitForTimeout(2500);
console.log('BUILD',(await build.locator('body').innerText()).slice(-2500));
if(await build.locator('.eval-build-panel').count())await build.locator('main').first().evaluate((e,r)=>{e.style.cssText=`position:fixed;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;overflow:hidden`;},rect);
await build.screenshot({path:out+'/build-initial.png'});await proto.screenshot({path:out+'/proto-initial.png'});
} else { await proto.screenshot({path:out+'/proto-initial.png'}); }
for(const [name,page] of ((process.env.PARITY_REFERENCE_ONLY === '1' || process.env.PROTOTYPE_ONLY === '1') ? [['proto',proto]] : [['proto',proto],['build',build]])) {
 await page.getByRole('button',{name:'编辑',exact:true}).click();await page.screenshot({path:out+'/'+name+'-editor.png'});await page.getByRole('button',{name:'取消',exact:true}).click();
 await page.getByRole('button',{name:'导入用例',exact:true}).click();await page.screenshot({path:out+'/'+name+'-import.png'});await page.getByRole('button',{name:'返回用例列表',exact:true}).click();
 await page.locator('.eval-case-toggle').click();await page.screenshot({path:out+'/'+name+'-case.png'});
 await page.locator('.eval-selection-bar input[type=checkbox]').check();await page.locator('.eval-case-run-button').click();await page.waitForTimeout(900);
 if(name==='proto') assert.deepEqual(JSON.parse(await page.locator('.cm-content').innerText()),fixture.runs[0].placeholderData);
 if(name==='build') {await page.locator('.cm-content').fill(JSON.stringify(fixture.runs[0].placeholderData,null,2));await page.locator('.cm-content').press('Meta+Home');await page.locator('.cm-scroller').evaluate(e=>e.scrollTop=0);}
 await page.locator('.eval-run-dialog [data-slot=dialog-body]').click({position:{x:2,y:2}});
 console.log(name,'JSONDOM',await page.locator('.cm-content').innerHTML());console.log(name,'CHIPSTYLE',await page.locator('.eval-placeholder-chip').first().evaluate(e=>({font:getComputedStyle(e).fontFamily,mono:getComputedStyle(e).getPropertyValue('--font-family-mono')})));console.log(name,'CONFIG',(await page.locator('body').innerText()).slice(-2200));await page.screenshot({path:out+'/'+name+'-config.png'});
 await page.locator('.eval-placeholder-syntax-link').first().click();await page.screenshot({path:out+'/'+name+'-syntax.png'});await page.keyboard.press('Escape');await page.locator('.eval-run-dialog').waitFor();
 await page.getByRole('button',{name:'全屏',exact:true}).click();assert.equal(await page.locator('.eval-run-setup[data-editor-fullscreen]').count(),1);await page.mouse.move(10,10);await page.getByRole('button',{name:'退出全屏',exact:true}).focus();await page.keyboard.press('Escape');await page.locator('.eval-run-setup[data-editor-fullscreen]').waitFor({state:'detached'});assert.equal(await page.locator('.eval-run-setup[data-editor-fullscreen]').count(),0);
 await page.locator('.eval-placeholder-chip').first().click();await page.locator('.eval-placeholder-field-preview').waitFor();await page.screenshot({path:out+'/'+name+'-field-reference.png'});await page.keyboard.press('Escape');
 await page.locator('.eval-placeholder-preview > summary').click();await page.screenshot({path:out+'/'+name+'-placeholder-preview.png'});await page.locator('.eval-placeholder-preview > summary').click();
 await page.keyboard.press('Escape');
 await page.locator('.eval-tabs').getByText('评测报告 (2)',{exact:true}).click();await page.waitForTimeout(500);
 await page.screenshot({path:out+'/'+name+'-reports.png'});
 await page.getByRole('button',{name:'查看报告 ER-20261114-203105',exact:true}).click();await page.waitForTimeout(900);
 console.log(name,'REPORT',(await page.locator('body').innerText()).slice(-1800));await page.screenshot({path:out+'/'+name+'-report-91.png'});console.log(name,'RECT',await page.locator('.eval-report-cover,.eval-report-frame').evaluateAll(es=>es.map(e=>({cls:e.className,rect:e.getBoundingClientRect().toJSON(),padding:getComputedStyle(e).padding,margin:getComputedStyle(e).margin}))));
 const frame=page.frameLocator('.eval-report-frame');await frame.locator('canvas').first().waitFor({state:'attached'});
 await frame.locator('[data-eval-session]').first().scrollIntoViewIfNeeded();await page.screenshot({path:out+'/'+name+'-session-entry.png'});if(name==='proto')await frame.locator('[data-eval-session]').first().click();
 if(name==='proto'){await page.getByRole('button',{name:'返回评测报告',exact:true}).waitFor();await page.screenshot({path:out+'/proto-session.png'});await page.getByRole('button',{name:'返回评测报告',exact:true}).click();await page.locator('.eval-report-frame').waitFor();}
 await page.getByRole('button',{name:'返回报告列表',exact:true}).click();
 await page.getByRole('button',{name:'查看报告 ER-20261114-203710',exact:true}).click();await page.waitForTimeout(500);
 await page.screenshot({path:out+'/'+name+'-report-100.png'});
 const toggle=page.locator('.eval-retest-disclosure');await toggle.click();await page.waitForTimeout(500);await page.screenshot({path:out+'/'+name+'-retest.png'});
 if(name==='proto'){
   await page.getByRole('button',{name:'归档报告',exact:true}).click();await page.getByRole('status').filter({hasText:'报告已归档'}).waitFor();await page.screenshot({path:out+'/proto-archive.png'});
   await page.getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('menuitem',{name:'下载报告',exact:true}).hover();await page.getByRole('menuitem',{name:'下载完整 ZIP',exact:true}).waitFor();console.log('ZIP-MENU',await page.getByRole('menuitem',{name:'下载完整 ZIP',exact:true}).evaluate(e=>{const r=e.getBoundingClientRect();return {rect:r.toJSON(),pointer:getComputedStyle(e).pointerEvents,parent:getComputedStyle(e.parentElement).pointerEvents,body:document.body.style.pointerEvents,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,400)}}));await page.screenshot({path:out+'/proto-download-menu.png'});await page.getByRole('menuitem',{name:'下载完整 ZIP',exact:true}).click();
   await page.getByRole('dialog',{name:'完整 ZIP 下载预览'}).waitFor();await page.waitForFunction(()=>!document.querySelector('.eval-download-footer [data-component=button]')?.disabled);await page.screenshot({path:out+'/proto-download.png'});const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载完整 ZIP',exact:true}).click();await (await download).saveAs(out+'/sales-report.zip');
 }

}
assert.deepEqual(failures,[]);await fs.writeFile(out+'/result.json',JSON.stringify({comparisonMode:process.env.PROTOTYPE_ONLY === '1' ? '原型部署流程验证' : (process.env.PARITY_REFERENCE_ONLY === '1' || process.env.PROTOTYPE_ONLY === '1') ? '本轮原型截图；参照已核对源码的同版本 Build 历史截图' : '同版本 Build 源组件实时截图',viewport:{width:1560,height:990},build:'5431880a7b',case:'EC-20261114-0006',reports:[91,100],panel:rect,pageErrors:failures},null,2));await browser.close();

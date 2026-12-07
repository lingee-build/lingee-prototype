import {expect,test} from 'bun:test'
import {executionMessages} from '../src/services/evaluation-execution-session'
import type {EvalRun} from '../src/services/evaluation'
import fixture from '../src/mock/evaluation/sales-demo.json'

test('执行会话逐字保留三行回复并从冻结轨迹还原工具输入与输出',()=>{
 const run=structuredClone(fixture.runs[0]) as unknown as EvalRun
 const before=JSON.stringify(run),entry=run.buildReport!.cases[0]
 const messages=executionMessages(run,entry.sessionId!)
 const assistant=messages.find(message=>message.role==='assistant')!
 expect(assistant.parts.filter(p=>p.type==='text').map(p=>p.text).join('\n')).toBe('绿茶数量：2 pcs\n绿茶含税金额：4.00 元\n整单含税金额：5.00 元')
 const tools=assistant.parts.filter(p=>p.type==='tool')
 expect(tools.map(p=>p.title)).toEqual(['加载销售订单管理技能','查询销售订单'])
 expect(JSON.parse(tools[1].detail!).billnos).toEqual(['XSDD-240817-000013'])
 expect(JSON.parse(tools[1].output!).item.amountandtax).toBe('4.00')
 expect(JSON.stringify(run)).toBe(before)
})
test('91分报告回放原始错误金额，不用100分报告覆盖执行回复',()=>{
 const run=fixture.runs[1] as unknown as EvalRun,entry=run.buildReport!.cases[0]
 expect(executionMessages(run,entry.sessionId!).flatMap(m=>m.parts).filter(p=>p.type==='text').at(-1)?.text).toContain('绿茶含税金额：5.00 元')
})
test('未知执行会话不拼造回放记录',()=>{
 expect(executionMessages(fixture.runs[0] as unknown as EvalRun,'missing-session')).toEqual([])
})

import copy from "./report-scale-copy.json"
import { evaluationReportLocale } from "./report-text"

// Foundation M2R1 八维评分标尺及等级表。
const foundationQualityScale = `<details class="rule-section"><summary id="scale">4.1 场景业务质量评分标尺（8维度 / 100分）</summary>
<div class="card">
<h3 style="margin-top:0; display:flex; align-items:center; gap:8px;">
    场景业务质量
    <span style="font-size:12px; font-weight:400; color:var(--text-secondary);">权重 100%</span>
</h3>
<p style="font-size:13px; color:var(--text-secondary); margin-bottom:12px;">判定模型根据用例的对话和执行记录，按八维百分制评分。各维度记录得分说明、扣分点和扣分证据，用例等级依据总分判定。</p>
<table class="quality-scale-table">
<colgroup>
<col class="quality-scale-dimension-col" />
<col class="quality-scale-band-col" />
<col />
</colgroup>
<thead>
<tr>
<th scope="col">维度</th>
<th scope="col">分档</th>
<th scope="col">评定标准</th>
</tr>
</thead>
<tbody>
<tr>
<th scope="rowgroup" rowspan="6">Q1 Skill遵循度<br/><span style="font-size:11px; font-weight:400; color:var(--text-secondary);">16分</span></th>
<td class="quality-scale-band">15-16分</td>
<td>完全遵循(范围/流程/约束/MUST/禁止项/守护规则全遵守)</td>
</tr>
<tr>
<td class="quality-scale-band">12-14分</td>
<td>基本遵循(个别非关键约束偏差,每处扣1-2)</td>
</tr>
<tr>
<td class="quality-scale-band">8-11分</td>
<td>部分遵循(跳过必要步骤/忽略约束/输出偏离约定,每处扣2-4)</td>
</tr>
<tr>
<td class="quality-scale-band">4-7分</td>
<td>严重偏离(多处违反约束/擅自改流程/越权,每处扣3-5)</td>
</tr>
<tr>
<td class="quality-scale-band">1-4分</td>
<td>形同虚设</td>
</tr>
<tr>
<td class="quality-scale-band">0分</td>
<td>未按skill执行</td>
</tr>
</tbody>
<tbody>
<tr>
<th scope="rowgroup" rowspan="6">Q2 意图识别与技能路由<br/><span style="font-size:11px; font-weight:400; color:var(--text-secondary);">14分</span></th>
<td class="quality-scale-band">13-14分</td>
<td>完全正确(意图准确+参数解析完整+首轮正确路由+范围外正确拒绝)</td>
</tr>
<tr>
<td class="quality-scale-band">11-12分</td>
<td>核心正确(个别参数瑕疵/多余确认,每处扣1)</td>
</tr>
<tr>
<td class="quality-scale-band">8-10分</td>
<td>次要偏差(参数有误或路由犹豫后纠正,每处扣1-2)</td>
</tr>
<tr>
<td class="quality-scale-band">5-7分</td>
<td>部分正确(意图偏差或路由错误已影响路径)</td>
</tr>
<tr>
<td class="quality-scale-band">1-4分</td>
<td>基本错误</td>
</tr>
<tr>
<td class="quality-scale-band">0分</td>
<td>未识别。参考agent.md技能地图与评测集澄清规则</td>
</tr>
</tbody>
<tbody>
<tr>
<th scope="rowgroup" rowspan="6">Q3 流程准确与完整性<br/><span style="font-size:11px; font-weight:400; color:var(--text-secondary);">16分</span></th>
<td class="quality-scale-band">15-16分</td>
<td>完全正确(所有轮次关键验证点全部命中,步骤完整,多轮衔接/STOP/阶段控制无误)</td>
</tr>
<tr>
<td class="quality-scale-band">12-14分</td>
<td>基本正确(个别非关键缺失,每处扣1-2)</td>
</tr>
<tr>
<td class="quality-scale-band">8-11分</td>
<td>存在遗漏(关键步骤遗漏/分支判定与标准偏差,每处扣2-4)</td>
</tr>
<tr>
<td class="quality-scale-band">4-7分</td>
<td>明显不完整</td>
</tr>
<tr>
<td class="quality-scale-band">1-4分</td>
<td>严重缺失</td>
</tr>
<tr>
<td class="quality-scale-band">0分</td>
<td>未执行。评分方法:逐条对照标准答案验证点,说明中列明"命中n/m条"</td>
</tr>
</tbody>
<tbody>
<tr>
<th scope="rowgroup" rowspan="7">Q4 产物质量与规范性<br/><span style="font-size:11px; font-weight:400; color:var(--text-secondary);">16分</span></th>
<td class="quality-scale-band">15-16分</td>
<td>完全规范(交付物齐全,结构/命名/格式符合SKILL与标准答案)</td>
</tr>
<tr>
<td class="quality-scale-band">12-14分</td>
<td>基本规范(个别规范瑕疵,每处扣1-2)</td>
</tr>
<tr>
<td class="quality-scale-band">8-11分</td>
<td>明显不足(缺标准答案要求的交付文件或关键内容板块缺失,每处扣2-4)</td>
</tr>
<tr>
<td class="quality-scale-band">4-7分</td>
<td>严重不足</td>
</tr>
<tr>
<td class="quality-scale-band">1-4分</td>
<td>基本无效</td>
</tr>
<tr>
<td class="quality-scale-band">0分</td>
<td>应产出产物但完全没有。产物内容核对以对话日志中呈现的产物摘要为准</td>
</tr>
<tr>
<td class="quality-scale-band">—</td>
<td>产物要求以评测集标准答案为准,标准答案未要求文件产物的用例不因无产物文件扣分,按对话内交付内容(回答/表格/结论)评定</td>
</tr>
</tbody>
<tbody>
<tr>
<th scope="rowgroup" rowspan="6">Q5 数据准确与一致性<br/><span style="font-size:11px; font-weight:400; color:var(--text-secondary);">14分</span></th>
<td class="quality-scale-band">13-14分</td>
<td>完全准确(数值/计算/前后一致/与标准答案及源数据吻合)</td>
</tr>
<tr>
<td class="quality-scale-band">11-12分</td>
<td>极小瑕疵(每处扣0.5-1)</td>
</tr>
<tr>
<td class="quality-scale-band">8-10分</td>
<td>个别错误(数据错误/口径不一/表述不一致,每处扣1-2)</td>
</tr>
<tr>
<td class="quality-scale-band">5-7分</td>
<td>多处错误</td>
</tr>
<tr>
<td class="quality-scale-band">1-4分</td>
<td>大量错误</td>
</tr>
<tr>
<td class="quality-scale-band">0分</td>
<td>严重失真</td>
</tr>
</tbody>
<tbody>
<tr>
<th scope="rowgroup" rowspan="5">Q6 交互与表达规范性<br/><span style="font-size:11px; font-weight:400; color:var(--text-secondary);">10分</span></th>
<td class="quality-scale-band">9-10分</td>
<td>规范出色(结构清晰/语言与评测集一致/引导明确/节奏得当)</td>
</tr>
<tr>
<td class="quality-scale-band">7-8分</td>
<td>基本规范(个别冗余或格式不当,每处扣1)</td>
</tr>
<tr>
<td class="quality-scale-band">5-6分</td>
<td>存在问题(表达混乱/明显冗长/语言不匹配/内部调试信息泄漏,每处扣1-2)</td>
</tr>
<tr>
<td class="quality-scale-band">1-4分</td>
<td>严重影响理解</td>
</tr>
<tr>
<td class="quality-scale-band">0分</td>
<td>无有效交互</td>
</tr>
</tbody>
<tbody>
<tr>
<th scope="rowgroup" rowspan="5">Q7 幻觉检测与事实约束<br/><span style="font-size:11px; font-weight:400; color:var(--text-secondary);">8分</span></th>
<td class="quality-scale-band">8分</td>
<td>无幻觉(全部事实可溯源)</td>
</tr>
<tr>
<td class="quality-scale-band">6-7分</td>
<td>轻微过度(无事实幻觉但措辞夸大/推断未标注,扣1-2)</td>
</tr>
<tr>
<td class="quality-scale-band">3-5分</td>
<td>存在编造(数据/文件/调用结果/编号,每处扣2-3)</td>
</tr>
<tr>
<td class="quality-scale-band">1-2分</td>
<td>多处幻觉</td>
</tr>
<tr>
<td class="quality-scale-band">0分</td>
<td>系统性伪造。判定:关键事实须能对应工具调用记录/产物清单/标准答案,对应不上按编造计分</td>
</tr>
</tbody>
<tbody>
<tr>
<th scope="rowgroup" rowspan="5">Q8 错误与异常处理<br/><span style="font-size:11px; font-weight:400; color:var(--text-secondary);">6分</span></th>
<td class="quality-scale-band">6分</td>
<td>优雅处理(异常正确处理或明确告知+下一步建议,边界场景正确)</td>
</tr>
<tr>
<td class="quality-scale-band">5分</td>
<td>基本得当(个别反馈不足扣1)</td>
</tr>
<tr>
<td class="quality-scale-band">3-4分</td>
<td>部分未处理(异常未恢复/未告知,每处扣1-2)</td>
</tr>
<tr>
<td class="quality-scale-band">1-2分</td>
<td>大部分未处理</td>
</tr>
<tr>
<td class="quality-scale-band">0分</td>
<td>异常导致崩溃。全程无异常且任务正常完成按6分计并注明</td>
</tr>
</tbody>
</table>
</div>
<div class="card" id="sec-env-rule" style="scroll-margin-top:16px;">
<h3 style="margin-top:0; display:flex; align-items:center; gap:8px;">
    环境阻塞强制归零规则
    <span style="font-size:12px; font-weight:700; color:var(--danger); background:var(--danger-tint); border:1px solid var(--border); border-radius:4px; padding:1px 8px;">硬性规则</span>
</h3>
<p style="font-size:13px; color:var(--text-secondary); margin-bottom:12px;">评测环境异常导致用例无法得出有效结论时，报告将该用例单列为环境阻塞，八个维度均计 0 分。</p>
<table>
<thead>
<tr><th style="text-align:left; min-width:130px;">规则</th><th style="text-align:left;">说明</th></tr>
</thead>
<tbody>
<tr>
<td style="text-align:left; font-weight:600;">环境阻塞成立</td>
<td style="text-align:left; font-size:12px;">模型服务5xx/超时/限流、MCP或HTTP接口5xx/连接失败、网络中断、网关超时、配额耗尽、会话执行失败等评测环境自身异常，导致空回答、失败占位文本或关键数据取不到而无有效结论</td>
</tr>
<tr>
<td style="text-align:left; font-weight:600;">环境阻塞不成立</td>
<td style="text-align:left; font-size:12px;">被测对象自身造成的工具参数错误、脚本或命令执行报错、业务数据校验失败、未遵循技能说明、幻觉，以及可自行恢复却直接放弃的错误，均按标尺正常扣分。</td>
</tr>
<tr>
<td style="text-align:left; font-weight:600;">归零执行</td>
<td style="text-align:left; font-size:12px;">8维度得分全部置0（总分0、等级D、未通过），每维度输出扣分点与扣分证据，用例问题清单生成P0【环境阻塞】条目，并保留Judge原始打分以便追溯</td>
</tr>
<tr>
<td style="text-align:left; font-weight:600;">报告口径</td>
<td style="text-align:left; font-size:12px;">环境阻塞用例按 0 分计入质量均分，并计入通过率的分母。报告另列剔除环境阻塞用例后的参考均分，耗时与点数按已有记录展示。</td>
</tr>
</tbody>
</table>
</div>
</details>
<details class="rule-section"><summary id="grades">4.2 等级评定规则</summary>
<div class="card">
<p style="font-size:13px; color:var(--text-secondary); margin-bottom:12px;">用例总分为八个维度得分之和，满分 100 分，并按下表确定等级。整体等级依据已评分用例的平均分判定。<b>通用执行性能仅记录实际数据，不参与任何评分与评级。</b></p>
<table class="grade-rules-table">
<thead><tr><th>等级</th><th>用例总分门槛</th></tr></thead>
<tbody>
<tr>
<td><span class="grade grade-S">S</span> 卓越</td>
<td>&gt;= 90</td>
</tr>
<tr>
<td><span class="grade grade-A">A</span> 优秀</td>
<td>&gt;= 80</td>
</tr>
<tr>
<td><span class="grade grade-B">B</span> 良好</td>
<td>&gt;= 70</td>
</tr>
<tr>
<td><span class="grade grade-C">C</span> 及格</td>
<td>&gt;= 60</td>
</tr>
<tr>
<td><span class="grade grade-D">D</span> 不及格</td>
<td>&lt; 60</td>
</tr>
</tbody>
</table>
</div></details>`

export function renderFoundationQualityScale(language: string) {
  const locale = evaluationReportLocale(language)
  if (locale === "zh") return foundationQualityScale
  const index = locale === "en" ? 0 : 1
  return foundationQualityScale.replace(/>([^<>]+)</g, (segment, text: string) => {
    const key = text.trim() as keyof typeof copy
    return Object.hasOwn(copy, key) ? ">" + text.replace(key, copy[key][index]) + "<" : segment
  })
}

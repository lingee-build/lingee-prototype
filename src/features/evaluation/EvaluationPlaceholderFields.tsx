import {useEffect,useRef,useState,Fragment} from 'react'
import {Icon} from '@/ui'
import {useT} from '@/i18n'
import {customPlaceholderReferences,renderPlaceholders,type PlaceholderData} from '@/vendor/build-evaluation/placeholders'
import {checksOf,turnsOf,type EvalCase} from '@/services/evaluation'

type Reference=ReturnType<typeof customPlaceholderReferences>[number]
type Occurrence={code:string;name:string;round:number;source:string;text:string;references:Reference[]}
export function EvaluationPlaceholderFields({cases,data}:{cases:EvalCase[];data?:PlaceholderData}) {
  const t=useT()
  const [hovered,setHovered]=useState<string>(),[opened,setOpened]=useState<string>()
  const fields=new Map<string,Occurrence[]>()
  for(const item of cases)turnsOf(item).forEach((turn,index)=>{
    const sources=[{source:t('proto.eval.input'),text:turn.input},{source:t('proto.evalUi.expected.answer'),text:checksOf(turn).map(check=>check.text).join('\n')},...Object.entries(turn.sourceFields??{}).filter(([key])=>/^(session|turn):/.test(key)).map(([source,text])=>({source,text}))]
    for(const source of sources){const refs=customPlaceholderReferences(source.text);for(const field of new Set(refs.map(ref=>ref.field)))fields.set(field,[...fields.get(field)??[],{code:item.code??item.id,name:item.name,round:index+1,...source,references:refs.filter(ref=>ref.field===field)}])}
  })
  if(!fields.size)return null
  return <div className="eval-placeholder-fields">{[...fields].map(([field,occurrences])=><Field key={field} field={field} occurrences={occurrences} data={data} expanded={opened===field||!opened&&hovered===field} pinned={opened===field} hover={setHovered} toggle={()=>{setOpened(opened===field?undefined:field);setHovered(undefined)}} close={()=>{setOpened(undefined);setHovered(undefined)}}/>)}</div>
}
function Field({field,occurrences,data,expanded,pinned,hover,toggle,close}:{field:string;occurrences:Occurrence[];data?:PlaceholderData;expanded:boolean;pinned:boolean;hover:(field?:string)=>void;toggle:()=>void;close:()=>void}) {
  const t=useT()
  const root=useRef<HTMLDivElement>(null),chip=useRef<HTMLButtonElement>(null),popup=useRef<HTMLDivElement>(null)
  const status=!data?'unchecked':renderPlaceholders(occurrences[0].references[0].raw,{mode:'expected',data}).errors.length?'missing':'filled'
  const label=status==='unchecked'?t('proto.evalUi.placeholder.pending'):status==='missing'?t('proto.evalUi.placeholder.missing'):t('proto.evalUi.placeholder.filled')
  useEffect(()=>{
    const anchor=chip.current,panel=popup.current
    if(!expanded||!anchor||!panel)return
    const update=()=>{const r=anchor.getBoundingClientRect(),bounds=anchor.closest('.eval-run-scroll')?.getBoundingClientRect()??{left:0,right:innerWidth,top:0,bottom:innerHeight};const width=Math.min(420,bounds.right-bounds.left-16),height=Math.min(220,Math.max(r.top-bounds.top-16,bounds.bottom-r.bottom-16));Object.assign(panel.style,{position:'fixed',width:width+'px',maxHeight:Math.max(0,height)+'px',left:Math.max(bounds.left+8,Math.min(r.left,bounds.right-width-8))+'px',top:(r.top-bounds.top>panel.offsetHeight+16?r.top-panel.offsetHeight-8:r.bottom+8)+'px',visibility:r.bottom<bounds.top||r.top>bounds.bottom?'hidden':'visible'})}
    const observer=new ResizeObserver(update);observer.observe(panel);observer.observe(anchor);update();window.addEventListener('scroll',update,true);window.addEventListener('resize',update)
    return()=>{observer.disconnect();window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update)}
  },[expanded])
  const grouped=[...new Set(occurrences.map(item=>item.code))]
  return <div ref={root} className="eval-placeholder-field" data-status={status} onPointerEnter={()=>hover(field)} onPointerLeave={()=>hover(undefined)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))close()}} onKeyDown={event=>{if(event.key==='Escape'&&expanded){event.preventDefault();event.stopPropagation();chip.current?.focus();close()}}}>
    <button ref={chip} type="button" className="eval-placeholder-chip" aria-label={`${field} · ${label}`} aria-expanded={expanded} onClick={toggle}>{status!=='unchecked'&&<Icon name={status==='filled'?'check':'warning-circle'} size="small"/>}{field}</button>
    {expanded&&<div ref={popup} className="eval-placeholder-field-preview" role="region" aria-label={field} tabIndex={pinned?0:-1}>
      <header><strong>{field}</strong><span>{label}</span></header><p className="eval-muted">{t('proto.evalUi.placeholder.summary',{cases:grouped.length,references:occurrences.reduce((count,item)=>count+item.references.length,0)})}</p>
      {grouped.map(code=><section key={code}><strong>{occurrences.find(item=>item.code===code)?.name||code}</strong>{occurrences.filter(item=>item.code===code).map((item,index)=><div className="eval-placeholder-occurrence" key={index}><small>{t('proto.evalUi.placeholder.occurrence',{round:item.round,source:item.source})}</small><p>{item.references.map((reference,j)=><Fragment key={reference.index}>{item.text.slice(j===0?0:item.references[j-1].index+item.references[j-1].raw.length,reference.index)}<mark>{reference.raw}</mark></Fragment>)}{item.text.slice(item.references.at(-1)!.index+item.references.at(-1)!.raw.length)}</p></div>)}</section>)}
    </div>}
  </div>
}

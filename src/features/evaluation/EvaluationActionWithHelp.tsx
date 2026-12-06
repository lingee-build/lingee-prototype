import {useEffect,useRef,useState,type ReactNode} from 'react'
import { Tooltip } from 'radix-ui'
import { Icon } from '@/ui'

/** 与 Build 一致：按钮可聚焦，说明支持悬停、键盘及 Escape 关闭。 */
export function EvaluationActionWithHelp({title,contents,sharing,primary,container,children}:{title:string;contents:string;sharing:string;primary?:boolean;container?:HTMLElement|null;children:ReactNode}) {
  const [open,setOpen]=useState(false)
  const timer=useRef<ReturnType<typeof setTimeout>>(undefined)
  const cancelClose=()=>clearTimeout(timer.current)
  const closeSoon=()=>{cancelClose();timer.current=setTimeout(()=>setOpen(false),150)}
  useEffect(()=>()=>clearTimeout(timer.current),[])
  return <div className="eval-action-with-help" data-primary={primary || undefined}>
    {children}
    <Tooltip.Root delayDuration={150} open={open} onOpenChange={setOpen}>
      <Tooltip.Trigger asChild><button type="button" className="eval-action-help-trigger" aria-label={title} onPointerEnter={cancelClose} onPointerLeave={closeSoon}><Icon name="help" size="small"/></button></Tooltip.Trigger>
      <Tooltip.Portal container={container}><Tooltip.Content className="eval-action-help" side="bottom" align="end" alignOffset={8} sideOffset={6} collisionPadding={8} onPointerEnter={cancelClose} onPointerLeave={closeSoon}>
        <div className="eval-action-help-title">{title}</div><p>{contents}</p><p>{sharing}</p>
      </Tooltip.Content></Tooltip.Portal>
    </Tooltip.Root>
  </div>
}

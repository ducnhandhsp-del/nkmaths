import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { invokeAdminCallable } from './firebase/callable'
import type { FirebaseClientConfig } from './firebase/config'
import { businessDay360 } from './student360'
import { prepare, type Settings, type Data } from './attentionData'
import type { Rules } from '../functions/src/shared/attention'
import type { Board } from '../functions/src/shared/attentionFlow'
import type { Workflow } from './AttentionSupport'

export type Save = (version:number, classId:string, patch:Partial<Rules>)=>Promise<void>

function createWorkflow(config:FirebaseClientConfig):Workflow {
  const call=<T,>(input:object)=>invokeAdminCallable<object,T>(config,'studentAttentionWorkflow',input,180000)
  return {read:(week,candidates)=>call<Board>({action:'read',week,candidates}),
    save:command=>call({action:'save',command}),close:week=>call({action:'close',week})}
}

const clock = () => businessDay360(new Date().toISOString())
export function useAttention(config: FirebaseClientConfig, active: string, finance:boolean, data:Data, ready:boolean) {
  const [stored,setSnapshot] = useState<Settings>()
  const snapshot = useMemo(()=>stored && stored.finance && !finance ? {...stored,finance:false} : stored,[stored,finance])
  const [error,setError] = useState(false)
  const [today,setToday] = useState(clock)
  const generation = useRef(0)
  const load = useCallback(async ()=>{
    const token = ++generation.current
    if (config.profile !== 'firebase' || !active) return
    try {
      const value = await invokeAdminCallable<{action:string},Settings>(config,'studentAttentionSettings',{action:'read'})
      if (token===generation.current) {
        setSnapshot({...value,finance:value.finance && finance})
        setError(false)
      }
    } catch {
      if (token===generation.current) {setSnapshot(undefined);setError(true)}
    }
  },[config,active,finance])
  useEffect(()=>{
    if (!active || config.profile !== 'firebase') return
    void load()
    const timer = window.setInterval(()=>setToday(clock()),60000)
    const focus = ()=>{setToday(clock());void load()}
    window.addEventListener('focus',focus)
    return ()=>{generation.current++;window.clearInterval(timer);window.removeEventListener('focus',focus)}
  },[load,active,config])
  const save: Save = async(version,classId,patch)=>{
    await invokeAdminCallable(config,'studentAttentionSettings',{action:'save',version,classId,rules:patch})
    await load()
  }
  const info = useMemo(()=>snapshot && active && (snapshot.version || active==='settings') && ready ? prepare(data,snapshot,today) :
    {cases:[],incomplete:0,deferred:false,supported:[]}, [snapshot,active,ready,data,today])
  const workflow=useMemo(()=>createWorkflow(config),[config])
  const props = snapshot && (snapshot.scope===null || snapshot.scope.length>0) ? {snapshot,info,today,ready,workflow} : null
  return {props,error,load,save}
}

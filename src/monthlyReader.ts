import type {FirebaseClientConfig} from './firebase/config'
import {invokeAdminCallable} from './firebase/callable'
import type {MonthlyReader} from './MonthlyDrafts'

export const createMonthlyReader=(config:FirebaseClientConfig):MonthlyReader=>{
  const read:MonthlyReader=(month,studentId='')=>invokeAdminCallable(config,'studentMonthlyDrafts',{month,studentId},180000)
  read.run=input=>invokeAdminCallable(config,'studentReportAction',input,180000)
  read.automate=input=>invokeAdminCallable(config,'studentMonthlyRun',input,300000)
  return read
}

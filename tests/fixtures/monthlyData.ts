import type {MonthlyInput} from '../../functions/src/shared/monthlyDrafts'
import type {Lesson360} from '../../functions/src/shared/student360'
export const studentId='HS001',classId='12A'
export function sample():MonthlyInput {
  const lessons:Lesson360[]=[]
  const checks:Extract<MonthlyInput['checks'],readonly unknown[]>[number][]=[]
  const exams:NonNullable<MonthlyInput['exams']>=[]
  const praise:Extract<MonthlyInput['praise'],readonly unknown[]>[number][]=[]
  const assignments:Extract<MonthlyInput['assignments'],readonly unknown[]>[number][]=[]
  for(const month of ['2026-11','2026-12']){
    const dec=month==='2026-12'
    for(let i=1;i<=12;i++){
      const date=month+'-'+String(i).padStart(2,'0')
      const absent=i>(dec?11:10)
      lessons.push({id:date,businessDate:date,classId,confirmed:true,status:'recorded',attendanceState:'complete',off:false,
        attendance:[{studentId,status:absent?'absent':'present',attendanceType:'regular'}]})
      if(!absent)checks.push({lessonId:date,studentId,homework:i<=(dec?10:8)?'full':'none',late:i<=(dec?2:3),
        formula:i===(dec?11:10)?'unchecked':i<=(dec?9:6)?'known':'weak',topic:'Xác suất'})
      if(i<=2)exams.push({id:date,date,classId,studentId,score:dec?7.8:6.5,weight:i,name:'Bài '+i,maxScore:10,status:'finalized',
        result:'scored',source:'nk',attempt:'official',comparisonGroup:'regular'})
      if(i<=(dec?3:1))praise.push({studentId,classId,id:date,date,confirmed:true,evidence:'Đã kiểm tra'})
      if(i<=6)assignments.push({studentId,classId,id:date,date,status:i<=(dec?5:4)?'completed':'pending'})
    }
  }
  return {names:new Map([[studentId,'Nguyễn Văn An'],['HS002','Đỗ Minh Khang'],['HS003','Trần Hà Anh']]),
    enrollments:[{studentId,classId,startDate:'2026-09-01',status:'active'},
      {studentId:'HS002',classId:'12B',startDate:'2026-12-01',status:'closed',endDate:'2026-12-15'},
      {studentId:'HS002',classId:'12C',startDate:'2026-12-16',status:'active'},
      {studentId:'HS003',classId:'12B',startDate:'',status:'active'}],lessons,checks,exams,praise,assignments}
}

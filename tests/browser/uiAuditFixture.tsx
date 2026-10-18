// Synthetic local fixture: no auth, hooks, API calls or persistent writes.
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../src/index.css';
import {DiaryModal} from '../../src/ModalDiary';
import TeachersTab from '../../src/TeachersTab';
import StudentsTab from '../../src/StudentsTab';
import FinanceTab from '../../src/FinanceTab';
import ReportsTab from '../../src/ReportsTab';
import ClassesTab from '../../src/ClassesTab';
import ScoresTab from '../../src/ScoresTab';
const noop=()=>{};
const students:any[]=[{id:'HS-LOCAL-A',name:'Học sinh thử An',status:'active',classId:'10A',teacher:'Giáo viên An',startDate:'2026-01-01',parent:'Phụ huynh An',phone:'0900000001'}, {id:'HS-LOCAL-B',name:'Học sinh thử Bình',status:'active',classId:'10B',teacher:'Giáo viên Bình',startDate:'2026-01-01',phone:'0900000002'}];
const classes:any[]=[{MaLop:'10A',MaGV:'GV-A',GiaoVien:'Giáo viên An',Buoi1:'CN 9h30',HocPhiMacDinh:600000,status:'active'},{MaLop:'10B',MaGV:'GV-B',GiaoVien:'Giáo viên Bình',Buoi1:'CN 19h15',HocPhiMacDinh:600000,status:'active'}];
const teachers:any[]=[{id:'GV-A',name:'Giáo viên An',status:'active'},{id:'GV-B',name:'Giáo viên Bình',status:'inactive'}];
const payments:any[]=[{id:'PT-LOCAL',docNum:'PT-LOCAL',studentId:'HS-LOCAL-A',studentName:'Học sinh thử An',amount:600000,maLop:'10A',teacherId:'GV-A',date:'01/10/2026',rawDate:'2026-10-01',month:10,year:2026,status:'confirmed',thangHP:10,namHP:2026}];
const tlogs:any[]=[{id:'L1',classId:'10A',date:'04/10/2026',rawDate:'2026-10-04',caDay:'9h30',attendanceList:[],status:'completed'},{id:'L2',classId:'10A',date:'11/10/2026',rawDate:'2026-10-11',caDay:'9h30',attendanceList:[],content:'Lớp nghỉ',lessonStatus:'off',status:'off'}];
function Fixture(){
 const [screen,setScreen]=useState('teachers');const [diary,setDiary]=useState(false);const [saved,setSaved]=useState<any>(null);const [q,setQ]=useState('');const [f,setF]=useState('');const [sub,setSub]=useState<any>('ledger');
 const common:any={students,payments,expenses:[],tlogs,uClasses:classes,curMo:10,curYr:2026,baseTuition:600000};
 const finance:any={...common,financeSubtab:sub,setFinanceSubtab:setSub,qF:q,setQF:setQ,fMo:'10/2026',setFMo:noop,fTch:'',setFTch:noop,fFC:f,setFFC:setF,fSt:'',setFSt:noop,pgF:1,setPgF:noop,filtFin:students.filter(s=>!q||s.name.includes(q)),isPaid:()=>false,schoolYear:'2026-2027',tuitionDueDay:10,canCreateDocuments:false,canReconcile:false,onReconcile:async()=>{},onViewInvoice:noop,onViewFinance:noop,onShowFAB:noop,onViewExpense:noop};
 return <><button onClick={()=>setDiary(true)}>Local diary 9h30</button><output aria-label="Local saved draft">{saved?JSON.stringify(saved):'No local draft'}</output>{diary&&<DiaryModal open onClose={()=>setDiary(false)} uniqueClasses={classes} students={students} isSaving={false} onSave={async draft=>{setSaved(draft);setDiary(false)}} preselectedClassId="10A" preselectedDate="2026-10-18" preselectedCaDay="9h30"/>}<nav aria-label="Local fixture" style={{padding:8,display:'flex',gap:8,flexWrap:'wrap',background:'#e2e8f0'}}>{['teachers','students','classes','finance','reports','scores'].map(s=><button key={s} onClick={()=>{setScreen(s);setQ('');setF('')}}>{s}</button>)}</nav><main style={{padding:12,maxWidth:1280,margin:'auto'}}>
 {screen==='teachers'&&<TeachersTab {...common} teachers={teachers} onSave={noop} isSaving={false}/>}
 {screen==='students'&&<StudentsTab {...common} filtS={students} pgS={1} setPgS={noop} qS={q} setQS={setQ} fCls={f} setFCls={setF} hideInactive={false} setHideInactive={noop} onViewStudent={noop} onEditStudent={noop} onAddStudent={noop} onBulkTransfer={noop}/>}
 {screen==='classes'&&<ClassesTab {...common} qCls={q} setQCls={setQ} fClsTeacher={f} setFClsTeacher={setF} onEditClass={noop} onAddClass={noop} uniqueBranches={[]}/>}
 {screen==='finance'&&<FinanceTab {...finance}/>}
 {screen==='reports'&&<ReportsTab {...common} summary={null} isPaid={()=>false}/>}
 {screen==='scores'&&<ScoresTab assessments={[{id:'AS-LOCAL',classId:'10A',name:'Bài thử hệ số',date:'04/10/2026',type:'quick',maxScore:10,weight:2,status:'draft'}] as any} scores={[]} rosters={{}} versions={{}} contractReady={true} students={students} uClasses={classes} loading={false} syncing={false} saving={false} onSaveAssessment={async()=>null as any} onSaveScores={async()=>null} onReopen={async()=>null} onSyncRoster={async()=>{}} onVoid={async()=>{}}/>}
 </main></>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);

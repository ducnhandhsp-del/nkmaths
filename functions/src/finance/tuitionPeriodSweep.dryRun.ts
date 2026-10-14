import { initializeApp,applicationDefault,deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { runTuitionPeriodSweep } from './tuitionPeriodSweep';
async function main(){
 const projectId=process.argv[2];
 if(!['ltnk-prod-20260728','ltnk-staging-20260715','ltnk-dev-20260715'].includes(projectId))throw Error('Choose an explicit allowed project');
 if(process.env.FIRESTORE_EMULATOR_HOST)throw Error('Live dry-run must not use emulator');
 const app=initializeApp({credential:applicationDefault(),projectId});
 try{console.log(JSON.stringify({projectId,externalWrites:0,...await runTuitionPeriodSweep(getFirestore(app),undefined,true)},null,2));}
 finally{await deleteApp(app);}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});


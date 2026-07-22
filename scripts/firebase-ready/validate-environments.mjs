import { existsSync, readFileSync } from 'node:fs';

const allowed={dev:'ltnk-dev-20260715',staging:'ltnk-staging-20260715'};
const parse=p=>Object.fromEntries(readFileSync(p,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x&&!x.startsWith('#')&&x.includes('=')).map(x=>{const i=x.indexOf('=');return[x.slice(0,i).trim(),x.slice(i+1).trim()]}));
const errors=[];
const rc=JSON.parse(readFileSync('.firebaserc','utf8'));
for(const [env,project] of Object.entries(allowed)){
 if(rc.projects?.[env]!==project)errors.push(`${env}: alias sai project`);
 const clientPath=`.env.firebase.${env}-admin.local`,functionPath=`functions/.env.${project}`;
 if(!existsSync(clientPath))errors.push(`${env}: thiếu ${clientPath}`);else{const e=parse(clientPath);if(e.VITE_FIREBASE_ENV!==env)errors.push(`${env}: VITE_FIREBASE_ENV sai`);if(e.VITE_FIREBASE_PROJECT_ID!==project)errors.push(`${env}: project client sai`);if(!['hybrid','firebase'].includes(e.VITE_BACKEND_PROFILE))errors.push(`${env}: profile không an toàn`);if(env==='staging'&&e.VITE_BACKEND_PROFILE!=='firebase')errors.push('staging: admin phải dùng firebase profile');if(e.VITE_FIREBASE_FUNCTIONS_REGION!=='asia-southeast1')errors.push(`${env}: region sai`);if(env==='staging'&&!e.VITE_FIREBASE_APP_CHECK_SITE_KEY)errors.push('staging: thiếu App Check');}
 if(!existsSync(functionPath)||parse(functionPath).LTN_FIREBASE_ENV!==env)errors.push(`${env}: functions environment sai`);
}
const firebase=JSON.parse(readFileSync('firebase.json','utf8')),publicDirs=(firebase.hosting||[]).map(x=>String(x.public||''));
if(publicDirs.some(x=>/vercel/i.test(x)))errors.push('Firebase hosting không được tham chiếu Vercel');
if(!publicDirs.includes('dist/firebase-staging-admin'))errors.push('Thiếu staging-admin hosting artifact');
if(existsSync('.vercel/project.json'))errors.push('Worktree Firebase không được liên kết Vercel');
if(errors.length){errors.forEach(x=>console.error(`FAIL ${x}`));process.exit(2)}
console.log(JSON.stringify({contractVersion:'firebase-environment-guard-v1',verified:true,allowed,region:'asia-southeast1',vercelDeploymentAllowed:false,productionDeploymentAllowed:false}));

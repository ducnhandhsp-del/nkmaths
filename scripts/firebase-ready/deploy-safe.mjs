import { spawnSync } from 'node:child_process';
const [environment,...rest]=process.argv.slice(2),projects={dev:'ltnk-dev-20260715',staging:'ltnk-staging-20260715'};
if(!projects[environment])throw new Error('Chỉ được deploy Firebase dev hoặc staging.');
if(rest.some(x=>/vercel|prod(uction)?/i.test(x)))throw new Error('Từ chối target Vercel/production.');
const only=rest[0]||'functions';
if(!/^(functions|hosting:staging-admin|functions,hosting:staging-admin)$/.test(only))throw new Error(`Target deploy không được phép: ${only}`);
const guard=spawnSync(process.execPath,['scripts/firebase-ready/validate-environments.mjs'],{stdio:'inherit',shell:false});if(guard.status!==0)process.exit(guard.status||2);
const cli=process.platform==='win32'?'npx.cmd':'npx',result=spawnSync(cli,['firebase','deploy','--project',environment,'--only',only,'--non-interactive'],{stdio:'inherit',shell:false});process.exit(result.status??1);

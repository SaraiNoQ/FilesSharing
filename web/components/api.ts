export type Role = 'admin' | 'read' | 'write';
export type Keys = Record<Role,string>;
export const emptyKeys = (): Keys => ({admin:'',read:'',write:''});
export const tokenStorage='files-sharing:tokens:v1';
export const roles: Role[]=['admin','read','write'];
export const hex=/^[0-9a-f]{64}$/;
export function browserKeys(): Keys {
  try {
    const raw=JSON.parse(localStorage.getItem(tokenStorage) || 'null');
    const result=emptyKeys();
    for(const role of roles) if(typeof raw?.[role]==='string' && (role==='admin'||hex.test(raw[role]))) result[role]=raw[role];
    return result;
  } catch {return emptyKeys();}
}
export function saveBrowserKeys(keys:Keys):boolean{
  try {
    if(Object.values(keys).some(Boolean))localStorage.setItem(tokenStorage,JSON.stringify(keys));
    else localStorage.removeItem(tokenStorage);
    return true;
  } catch{return false;}
}
export class RequestError extends Error {
  constructor(message:string,public status:number){super(message);}
}
export async function api<T>(path:string,key:string,init:RequestInit={}):Promise<T>{
  let response:Response;
  try { response=await fetch(path,{...init,cache:'no-store',headers:{...init.headers,Authorization:'Bearer '+key}}); }
  catch(error){if(init.signal?.aborted)throw error;throw new RequestError('连接失败，请检查网络。',0);}
  const value=await response.json().catch(()=>null);
  if(!response.ok||!value) throw new RequestError(
    response.status===503&&path.startsWith('/api/clipboard')?'剪贴板尚未配置，请检查 Worker 的读写令牌。':value?.error||'请求失败（HTTP '+response.status+'）',
    response.status,
  );
  return value as T;
}
export const reason=(error:unknown)=>error instanceof Error?error.message:'操作未完成，请重试。';
export type CredentialActions={keys:Keys;openKey:(role:Role,onSave?:(key:string)=>void)=>void;invalidate:(role:Role,key:string)=>void};
export type Clip={id:number;content:string;created_at:number};

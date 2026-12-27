export function allowedOrigin(origin:string|undefined,host:string|undefined){
 if(process.env.NODE_ENV==='production')return !!origin&&origin===process.env.PUBLIC_ORIGIN;
 if(!origin)return true;
 if(origin===process.env.PUBLIC_ORIGIN||['http://127.0.0.1:5173','http://localhost:5173','http://web:5173'].includes(origin))return true;
 try{return new URL(origin).host===host;}catch{return false;}
}

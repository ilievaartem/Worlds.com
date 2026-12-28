import {robots,siteOrigin} from '../../../src/site';
export const dynamic='force-static';
export function GET(){
  return new Response(robots(siteOrigin(process.env.WORLDS_PUBLIC_URL)),{headers:{'Content-Type':'text/plain; charset=utf-8'}});
}

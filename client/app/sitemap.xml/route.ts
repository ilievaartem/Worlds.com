import {sitemap,siteOrigin} from '../../../src/site';
export const dynamic='force-static';
export function GET(){
  return new Response(sitemap(siteOrigin(process.env.WORLDS_PUBLIC_URL)),{headers:{'Content-Type':'application/xml; charset=utf-8'}});
}

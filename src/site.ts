export const pages = {
  '/': {
    title: 'worlds.reboot — 3D-світи WorldsPlayer у браузері',
    description: 'Відвідайте Ground Zero, оберіть аватара, подорожуйте порталами та спілкуйтеся з друзями у WorldsPlayer. Класичний і сучасний режими доступні в одному браузері.'
  },
  '/guide/': {
    title: 'Як грати у WorldsPlayer — керування та портали | worlds.reboot',
    description: 'Як почати гру, змінити аватара, знайти кімнату, надіслати повідомлення й запросити друга на танець. Клавіші для Classic і Modern.'
  }
};
export type Path = keyof typeof pages;
export function siteOrigin(raw?:string){
  if(!raw)return '';
  const url=new URL(raw);
  if(url.protocol!=='https:'||url.origin!==raw.replace(/\/$/,'')||url.hostname==='localhost')
    throw Error('WORLDS_PUBLIC_URL must be an HTTPS origin without a path');
  return url.origin;
}
export function robots(origin:string){
  return origin?'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /imported/\nDisallow: /ws\nSitemap: '+origin+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n';
}
export function sitemap(origin:string){
  const entries=origin?Object.keys(pages).map(path=>'<url><loc>'+origin+path+'</loc></url>').join(''):'';
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+entries+'</urlset>';
}

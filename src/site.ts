export const pages = {
  '/': {
    title: 'worlds.reboot — Explore WorldsPlayer in your browser',
    description: 'Visit Ground Zero, choose an avatar, explore portals and chat with friends in Classic or Modern mode.'
  },
  '/guide/': {
    title: 'How to play WorldsPlayer — Controls and portals | worlds.reboot',
    description: 'Learn how to join a room, change avatars, chat and invite friends to dance in both editions.'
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

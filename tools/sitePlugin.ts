import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Plugin} from 'vite';
import {SiteCopy} from '../src/SiteCopy';
import {pages,robots,sitemap,siteOrigin,type Path} from '../src/site';

// Keep the standalone Vite client and the Next release on the same public routes.
export function sitePlugin():Plugin{
 const origin=siteOrigin(process.env.WORLDS_PUBLIC_URL);
 const base=origin||'http://localhost:5173';
 function head(path:Path){
   const {title,description}=pages[path];
   return `<title>${title}</title>
   <link rel="stylesheet" href="/site.css">
   <meta name="description" content="${description}">
   <meta name="robots" content="${origin?'index, follow':'noindex, nofollow'}">
   ${origin?'<link rel="canonical" href="'+origin+path+'">':''}
   <meta property="og:type" content="website">
   <meta property="og:locale" content="en_US">
   <meta property="og:site_name" content="worlds.reboot">
   <meta property="og:title" content="${title}">
   <meta property="og:description" content="${description}">
   <meta property="og:url" content="${base+path}">
   <meta property="og:image" content="${base}/worlds-share.jpg">
   <meta property="og:image:width" content="1200">
   <meta property="og:image:height" content="630">
   <meta name="twitter:card" content="summary_large_image">
   <meta name="twitter:image" content="${base}/worlds-share.jpg">`;
 }
 const guide='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+head('/guide/')+'</head><body>'+renderToStaticMarkup(createElement(SiteCopy,{guide:true}))+'</body></html>';
 const files=new Map<string,[string,string|Buffer]>([
   ['guide/index.html',['text/html; charset=utf-8',guide]],
   ['robots.txt',['text/plain',robots(origin)]],
   ['sitemap.xml',['application/xml',sitemap(origin)]],
   ...(['site.css','worlds-share.jpg','reception.webp'] as const).map((file,i):[string,[string,Buffer]]=>[file,[['text/css','image/jpeg','image/webp'][i],readFileSync('client/public/'+file)]])
 ]);
 return {
   name:'worlds-public-pages',
   transformIndexHtml(html){
     return html.replace('<!--site-head-->',head('/')).replace('<!--site-copy-->',renderToStaticMarkup(createElement(SiteCopy)));
   },
   configureServer(server){
     server.middlewares.use((req,res,next)=>{
       const path=req.url?.split('?')[0].slice(1)??'';
       const file=files.get(path==='guide/'?'guide/index.html':path);
       if(!file)return next();
       res.setHeader('Content-Type',file[0]);res.end(file[1]);
     });
   },
   generateBundle(){
     for(const [fileName,[,source]] of files)this.emitFile({type:'asset',fileName,source});
   }
 };
}

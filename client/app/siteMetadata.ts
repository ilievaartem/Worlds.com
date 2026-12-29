import type {Metadata} from 'next';
import {pages,siteOrigin,type Path} from '../../src/site';

export function siteMetadata(path:Path):Metadata{
  const origin=siteOrigin(process.env.WORLDS_PUBLIC_URL);
  const base=origin||'http://localhost:5174';
  const page=pages[path];
  const image=base+'/worlds-share.jpg';
  return {...page,robots:{index:!!origin,follow:!!origin},
    alternates:origin?{canonical:origin+path}:undefined,
    openGraph:{...page,type:'website',locale:'en_US',siteName:'worlds.reboot',url:base+path,
      images:[{url:image,width:1200,height:630,alt:'worlds.reboot — Ground Zero'}]},
    twitter:{...page,card:'summary_large_image',images:[image]}};
}

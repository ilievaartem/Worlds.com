import {useText,LanguageSelect} from './Language';
import {useEffect,useState} from 'react';

function Logo(){
  return <svg viewBox="0 0 400 205" className="orbit-logo" role="img" aria-label="worlds.reboot">
    <path d="M66 99 Q276 -47 258 95 L279 95 C317 -21 183 10 66 99" fill="#c6df29"/>
    <path d="M236 123 Q201 185 103 201 Q194 177 249 123Z" fill="#ef8815"/>
    <g fill="white" fontFamily="Arial Black,Arial,sans-serif" fontWeight="1000" stroke="white" strokeWidth="1.5">
      <text x="64" y="120" fontSize="39" textLength="250" lengthAdjust="spacingAndGlyphs" transform="skewX(-26)">W<tspan fill="#ed8211" stroke="#ed8211">O</tspan>RLDS</text>
      <text x="260" y="119" fontSize="31" textLength="137" lengthAdjust="spacingAndGlyphs">.reboot</text>
    </g>
  </svg>
}

type Props={
  notice?:string;
  studio?:()=>void;
  modern:boolean; select:(modern:boolean)=>void; room:string; world:string; name:string;
  ready:boolean; problem:string; resume:string; play:(resume:boolean)=>void;
  open:(target:'avatar'|'worlds'|'settings'|'account'|'credits')=>void;
};

export function Launcher(p:Props){
  const t=useText();
  const [intro,setIntro]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{const timer=setTimeout(()=>setIntro(false),1700);return ()=>clearTimeout(timer)},[]);
  if(intro)return <button className="orbit-boot" data-testid="skip-intro" onClick={()=>setIntro(false)}><Logo/><span>{t('Пропустити ›')}</span></button>;
  return <section className="launch" data-testid="launcher" aria-label={t('Головне меню')}>
    <div className="launch-controls">
      <LanguageSelect place="launcher"/>
      <h1 className="launch-title" aria-label="worlds.reboot"><Logo/></h1>
      <p className="launch-summary">{t('Досліджуйте 3D-світи, зустрічайтеся з друзями й подорожуйте порталами.')}</p>
      <a className="launch-guide" href="/guide/" data-testid="launch-guide">{t('Як грати у WorldsPlayer ↗')}</a>
      <div className="switch-edition" aria-label={t('Версія гри')}>
        {[t('Класична'),t('Сучасна')].map((title,i)=><button key={title} data-testid={i?'launch-modern':'launch-classic'} aria-pressed={p.modern===!!i} onClick={()=>p.select(!!i)}>{title}</button>)}
      </div>
      <button className="launch-primary" data-testid="play" disabled={!p.ready} onClick={()=>p.play(false)}>{p.ready?t('Грати'):t('Завантаження…')} <span>→</span></button>
      {p.resume&&<button data-testid="continue" disabled={!p.ready} onClick={()=>p.play(true)}>{t('Продовжити ·')} {p.resume}</button>}
      {(['worlds','avatar','settings','account','credits'] as const).map((id,i)=>
        <button key={id} data-testid={'launch-'+id} onClick={()=>p.open(id)}>
          {[t('Вибрати світ'),t('Персонаж'),t('Налаштування'),p.name.startsWith('Гість')?t('Вхід / Реєстрація'):t('Друзі та пошта'),t('Про гру')][i]}
        </button>)}
      {p.studio&&<button data-testid="launch-studio" onClick={p.studio}>WorldsShaper</button>}
      <small role="status">{p.problem|| (p.ready?p.name:t('Підготовка сцени й текстур…'))}</small>
      {p.notice&&<small data-testid="checkpoint-status" role="status">{p.notice}</small>}
      {p.problem&&<button data-testid="launch-retry" onClick={()=>location.reload()}>{t('Повторити')}</button>}
    </div>
    <div className="launch-place"><small>{p.modern?'EXPEDITION':'WORLDSPLAYER'}　 /　 {p.world}</small><strong>{p.room}</strong></div>
  </section>
}

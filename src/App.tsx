import { useEffect, useRef, useState } from 'react';
import { WorldViewer } from './WorldViewer';
import type { AvatarOutfit, AvatarSlot, ViewStats, WorldData } from './types';
import { AvatarPreview } from './AvatarPreview';
import { avatarSlotLabels, validOutfit } from './AvatarActor';
import { useRoomConnection } from './useRoomConnection';
import { saved, saveStored } from './storage';
import { bookmarkFile, downloadJson, locationUrl, readBookmarkFile, roomFromUrl } from './navigation';
import { RoomMap } from './RoomMap';
import {AccountPanel,accountApi,type Account} from './AccountPanel';
import {OnlineFriends} from './OnlineFriends';
import {TravelStick} from './TravelStick';

const initialStats: ViewStats = { position: [0, 0, 0], meshes: 0, triangles: 0, fps: 0 };
type Panel = 'help' | 'map' | 'report' | 'avatar' | 'portals' | 'bookmarks' | 'actions' | 'external' | 'worlds' | 'settings' | 'people' | null;

export function App() {
  const [modern,setModern]=useState(()=>saved<boolean>('worlds-modern',false)===true);
  const [smoothPixels,setSmoothPixels]=useState(()=>saved<boolean>('worlds-modern-retro',false));
  const [compact,setCompact]=useState(false);
  const [accountOpen,setAccountOpen]=useState(false);
  const [accountId,setAccountId]=useState('');
  function accountChanged(user:Account|null){setAccountId(user?.id??'');const next=user?{name:user.name,avatarId:user.avatarId,outfit:user.outfit}:{name:`Гість-${Math.random().toString(16).slice(2,6)}`,avatarId:'penguin',outfit:{}};setProfile(next);saveStored('worlds-profile',next);}
  async function persistProfile(next:typeof profile){try{if(accountId)await accountApi('/me','PATCH',next);setProfile(next);saveStored('worlds-profile',next);return true;}catch(e){log((e as Error).message);return false;}}
  const [data, setData] = useState<WorldData | null>(null);
  const [error, setError] = useState('');
  const [roomId, setActiveRoomId] = useState<number | null>(null);
  const [requestedRoomId, setRoomId] = useState<number | null>(null);
  const [worldLoading, setWorldLoading] = useState(false);
  const [worldLoadError, setWorldLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [stats, setStats] = useState(initialStats);
  const [panel, setPanel] = useState<Panel>(null);
  const [wireframe, setWireframe] = useState(() => saved('worlds-wireframe', false));
  const [pixelated, setPixelated] = useState(() => saved('worlds-pixelated', true));
  const [sidebar, setSidebar] = useState(false);
  const [events, setEvents] = useState<string[]>(['Запуск браузерного перегляду…']);
  const [renderError, setRenderError] = useState('');
  const [profile, setProfile] = useState(() => saved<{name:string;avatarId:string;outfit?:AvatarOutfit}>('worlds-profile', { name: `Гість-${Math.random().toString(16).slice(2, 6)}`, avatarId: 'penguin', outfit:{} }));
  const [draftName, setDraftName] = useState(profile.name);
  const [draftAvatar, setDraftAvatar] = useState(profile.avatarId);
  const [draftOutfit,setDraftOutfit] = useState<AvatarOutfit>(profile.outfit ?? {});
  const [avatarAnimation,setAvatarAnimation] = useState('idle');
  const [previewAnimation,setPreviewAnimation] = useState('idle');
  const [chatText, setChatText] = useState('');
  const [recipient, setRecipient] = useState('');
  const [consoleTab, setConsoleTab] = useState<'chat' | 'log'>('chat');
  const [walking, setWalking] = useState(() => saved('worlds-walking', true));
  const [animations, setAnimations] = useState(() => saved('worlds-animations', true));
  const [cameraMode, setCameraMode] = useState<'first'|'third'>(() => saved<string>('worlds-camera', 'third') === 'third' ? 'third' : 'first');
  const [fieldOfView, setFieldOfView] = useState(() => Math.max(45, Math.min(100, saved('worlds-fov', 65))));
  const [cameraDistance, setCameraDistance] = useState(() => Math.max(120, Math.min(600, saved('worlds-camera-distance', 250))));
  const [minimap, setMinimap] = useState(() => saved('worlds-minimap', false));
  const [chatQuery, setChatQuery] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [placeNotice, setPlaceNotice] = useState('');
  const [fullScreen, setFullScreen] = useState(false);
  const [worldQuery, setWorldQuery] = useState('');
  const [sound, setSound] = useState(false);
  const [volume, setVolume] = useState(() => Math.max(0, Math.min(1, saved<number>('worlds-volume', .5))));
  const [track, setTrack] = useState('');
  const [musicPlaying, setMusicPlaying] = useState(false);
  const music = useRef<HTMLAudioElement>(null);
  const [chatHeight, setChatHeight] = useState(() => Math.max(110, Math.min(400, saved<number>('worlds-chat-height', 130))));
  const resizeChat = useRef<{ y: number; height: number } | null>(null);
  const [muted, setMuted] = useState<string[]>(() => saved('worlds-muted-names', []));
  const [emoji, setEmoji] = useState(false);
  const [bookmarks, setBookmarks] = useState<number[]>(() => saved('worlds-bookmarks', []));
  const [navigation, setNavigation] = useState<{entries:number[];cursor:number}>({entries:[],cursor:-1});
  const history = navigation.entries, historyCursor = navigation.cursor;
  const [portalOptions, setPortalOptions] = useState<{ id: number; name: string; room: string; world: string; available: boolean }[]>([]);
  const [actionOptions, setActionOptions] = useState<{ id: number; name: string }[]>([]);
  const [externalUrl, setExternalUrl] = useState('');
  const chatLog = useRef<HTMLDivElement>(null);
  const online = useRoomConnection(roomId, profile.name, profile.avatarId, stats, data ? validOutfit(data,profile.avatarId,profile.outfit) : {}, accountId);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<WorldViewer | null>(null);
  const shell = useRef<HTMLElement>(null);
  const pendingPose = useRef<{position:number[];yaw:number;pitch:number}|null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelTrigger = useRef<HTMLElement | null>(null);
  const roomName = data?.rooms.find(r => r.id === roomId)?.name ?? 'Завантаження';
  const currentWorldId = data?.rooms.find(r => r.id === roomId)?.worldId;
  const currentWorld = data?.worlds?.find(w => w.id === currentWorldId);
  const worldRooms = data?.rooms.filter(r => !currentWorldId || r.worldId === currentWorldId) ?? [];
  const worldName = currentWorld?.name ?? 'Ground Zero';
  const activeReport = currentWorld?.report ?? data?.report;
  const visibleMessages = online.messages.filter(m => !muted.includes(m.name) && `${m.name} ${m.text}`.toLowerCase().includes(chatQuery.toLowerCase()));
  const tracks = data?.audioTracks?.filter(t => t.worldId === currentWorldId) ?? [];

  function log(message: string) {
    setEvents(previous => [...previous.slice(-7), message]);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch('/imported/world.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw new Error('Спершу імпортуйте оригінальні ресурси.');
        return response.json() as Promise<WorldData>;
      })
      .then(value => {
        if (!value.rooms?.length || !value.graph?.objects) throw new Error('Некоректний файл імпорту.');
        setData(value);
        const first = value.rooms.find(r => r.name === 'Reception') ?? value.rooms[0];
        const linked = roomFromUrl(value, location.href);
        if (linked) {
          const params = new URL(location.href).searchParams;
          const position = params.get('position')?.split(',').map(Number);
          const yaw = Number(params.get('yaw') ?? 0), pitch = Number(params.get('pitch') ?? 0);
          if (position?.length === 3 && position.every(v => Number.isFinite(v) && Math.abs(v) <= 1e6) && Number.isFinite(yaw) && Number.isFinite(pitch)) pendingPose.current = {position,yaw,pitch};
        }
        setRoomId(linked?.id ?? first.id);
        setEvents([`Імпортовано ${value.worlds?.length ?? 1} світів, ${value.rooms.length} кімнат.`, 'Незалежний локальний сервер кімнат. Історична мережа Worlds не використовується.']);
      })
      .catch(reason => { if (!controller.signal.aborted) setError(String(reason.message ?? reason)); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!data || !host.current) return;
    try {
      const instance = new WorldViewer(host.current, data, {
        stats: setStats,
        portal: (name, id) => {
          const destination = data.rooms.find(room => id === undefined ? room.name === name : room.id === id);
          if (destination) setRoomId(destination.id);
          else log(`Кімната ${name} недоступна в цьому імпорті.`);
        },
        status: log,
        avatar: source => {
          const name=source?.match(/^avatar:([a-z0-9_-]+)[.]/i)?.[1]?.toLowerCase();
          const original=data.avatars?.find(a=>a.id==='3d-'+name);
          if(original){setProfile(previous=>{const next={...previous,avatarId:original.id,outfit:{}};saveStored('worlds-profile',next);return next;});log(`Обрано оригінальний персонаж: ${original.label}.`);}
          else {if(source)log(`Цього персонажа немає в архіві: ${source}`);setPanel('avatar');}
        },
        external: url => { setExternalUrl(url); setPanel('external'); },
      });
      viewer.current = instance;
      instance.setWalking(walking); instance.setAnimations(animations);
      instance.setWireframe(wireframe); instance.setPixelated(pixelated);
      instance.setCameraMode(cameraMode); instance.setFieldOfView(fieldOfView);
      instance.setThirdPersonDistance(cameraDistance); instance.setSelfAvatar(profile.avatarId,profile.outfit);
      return () => { instance.dispose(); viewer.current = null; };
    } catch (reason) {
      setRenderError(`Не вдалося запустити 3D. Увімкніть WebGL та апаратне прискорення браузера. ${String(reason)}`);
    }
  }, [data]);

  useEffect(() => {
    if (requestedRoomId === null || !data || !viewer.current) return;
    let cancelled = false;
    const instance = viewer.current;
    setWorldLoading(true); setWorldLoadError('');
    void instance.visitRoom(requestedRoomId).then(opened => {
      if (!cancelled && opened) { setActiveRoomId(requestedRoomId); setWorldLoading(false); }
    }).catch(reason => {
      if (!cancelled) { setWorldLoadError(String(reason.message ?? reason)); setWorldLoading(false); }
    });
    return () => { cancelled = true; };
  }, [requestedRoomId, data, loadAttempt]);

  useEffect(() => {
    if (roomId === null) return;
    if (pendingPose.current && viewer.current) { const pose = pendingPose.current; viewer.current.setPose(pose.position, pose.yaw, pose.pitch); pendingPose.current = null; }
    setPortalOptions(viewer.current?.getPortals() ?? []);
    setActionOptions(viewer.current?.getActions() ?? []);
    setRecipient('');
    setNavigation(previous => {
      if (previous.entries[previous.cursor] === roomId) return previous;
      const entries = [...previous.entries.slice(0, previous.cursor + 1), roomId].slice(-100);
      return { entries, cursor: entries.length - 1 };
    });
    log(`Відкрито кімнату: ${data?.rooms.find(r => r.id === roomId)?.name ?? roomId}.`);
  }, [roomId, data]);

  useEffect(() => { viewer.current?.setPeers(online.players, online.selfId); }, [online.players, online.selfId, roomId]);
  useEffect(() => { chatLog.current?.scrollTo({ top: chatLog.current.scrollHeight }); }, [online.messages]);
  useEffect(() => { viewer.current?.setWalking(walking); }, [walking]);
  useEffect(() => { viewer.current?.setAnimations(animations); }, [animations]);
  useEffect(() => { viewer.current?.setAudio(sound, volume); if (music.current) { music.current.volume = volume; if (!sound) music.current.pause(); } }, [sound, volume, data]);
  useEffect(() => { setTrack(''); music.current?.pause(); }, [currentWorldId]);
  useEffect(() => { saveStored('worlds-chat-height', chatHeight); }, [chatHeight]);
  useEffect(() => { viewer.current?.setCameraMode(cameraMode); saveStored('worlds-camera', cameraMode); }, [cameraMode]);
  useEffect(() => { viewer.current?.setFieldOfView(fieldOfView); saveStored('worlds-fov', fieldOfView); }, [fieldOfView]);
  useEffect(() => { viewer.current?.setThirdPersonDistance(cameraDistance); saveStored('worlds-camera-distance', cameraDistance); }, [cameraDistance]);
  useEffect(() => { viewer.current?.setSelfAvatar(profile.avatarId,profile.outfit); }, [profile.avatarId,profile.outfit]);
  useEffect(() => { saveStored('worlds-minimap', minimap); }, [minimap]);
  useEffect(() => {
    const stop = () => { if (document.hidden) viewer.current?.stopMovement(); };
    const full = () => setFullScreen(!!document.fullscreenElement);
    const blur = () => viewer.current?.stopMovement();
    document.addEventListener('visibilitychange', stop); document.addEventListener('fullscreenchange', full); window.addEventListener('blur', blur);
    return () => { document.removeEventListener('visibilitychange', stop); document.removeEventListener('fullscreenchange', full); window.removeEventListener('blur', blur); };
  }, []);
  useEffect(() => { if (panel || accountOpen) viewer.current?.stopMovement(); }, [panel,accountOpen]);
  useEffect(() => {
    setChatText('');setRecipient('');setEmoji(false);setChatQuery('');
  },[accountId]);
  useEffect(() => { if (recipient && !online.players.some(p => p.id === recipient)) setRecipient(''); }, [online.players, recipient]);

  function toggleMute(name: string) {
    const next = muted.includes(name) ? muted.filter(n => n !== name) : [...muted, name];
    setMuted(next); saveStored('worlds-muted-names', next);
  }
  function visitWorld(id: string) {
    const world = data?.worlds?.find(w => w.id === id);
    const room = data?.rooms.find(r => r.worldId === id && r.name === world?.defaultRoom)
      ?? data?.rooms.find(r => r.worldId === id);
    if (room) { setRoomId(room.id); setQuery(''); setSidebar(false); closePanel(); }
  }
  function playTrack(url: string) {
    setTrack(url);
    music.current?.pause();
  }

  function historyStep(delta: number) {
    const next = historyCursor + delta;
    if (next < 0 || next >= history.length) return;
    setNavigation(previous => ({...previous,cursor:next})); setRoomId(history[next]);
  }

  function toggleBookmark() {
    if (roomId === null) return;
    const next = bookmarks.includes(roomId) ? bookmarks.filter(id => id !== roomId) : [...bookmarks, roomId];
    setBookmarks(next); saveStored('worlds-bookmarks', next);
  }

  useEffect(() => {
    viewer.current?.setWireframe(wireframe);
    saveStored('worlds-wireframe', wireframe);
  }, [wireframe]);

  useEffect(() => {
    viewer.current?.setModern(modern);
    viewer.current?.setPixelated(modern?smoothPixels:pixelated);
    saveStored('worlds-modern',modern);
    saveStored('worlds-modern-retro',smoothPixels);
    saveStored('worlds-pixelated', pixelated);
  }, [modern,smoothPixels,pixelated,data]);

  useEffect(() => {
    if (panel) dialogRef.current?.showModal();
    else if (dialogRef.current?.open) dialogRef.current.close();
  }, [panel]);

  function openPanel(value: Panel) {
    panelTrigger.current = document.activeElement as HTMLElement;
    setPanel(value);
  }

  function closePanel() {
    setPanel(null);
    panelTrigger.current?.focus();
  }

  function home() {
    const reception = data?.rooms.find(r => r.name === 'Reception');
    if (reception) setRoomId(reception.id);
    else viewer.current?.resetCamera();
  }

  async function sharePlace() {
    if (!data || roomId === null) return;
    const url = new URL(locationUrl(data,roomId,location.href)); const pose = viewer.current?.getPose();
    if (pose) { url.searchParams.set('position',pose.position.map(v=>Math.round(v)).join(',')); url.searchParams.set('yaw',String(pose.yaw)); url.searchParams.set('pitch',String(pose.pitch)); }
    const text = url.toString(); setPlaceNotice(text);
    try { await navigator.clipboard.writeText(text); log('Посилання на місце скопійовано.'); } catch { log('Виділіть посилання у вікні закладок для копіювання.'); }
  }
  async function importBookmarks(file?: File) {
    if (!file || !data) return;
    try { if (file.size > 200_000) throw new Error('Файл надто великий.'); const ids=readBookmarkFile(data,JSON.parse(await file.text())); const next=[...new Set([...bookmarks,...ids])].slice(0,500);setBookmarks(next);saveStored('worlds-bookmarks',next);setPlaceNotice(`Додано місць із файлу: ${ids.length}. Недоступні світи пропущено.`); } catch (reason) { setPlaceNotice(`Не вдалося імпортувати: ${String(reason instanceof Error ? reason.message : reason)}`); }
  }
  function sendChat() {
    const text=chatText.trim(); if (!text) return;
    if (text==='/clear') { online.clearMessages(); setChatText(''); return; }
    if (text==='/help') { log('Чат: /me дія · /say текст · /w "ім’я" текст · /clear · /where · /help'); setConsoleTab('log'); setChatText(''); return; }
    if (text==='/where') { log(`Ви тут: ${worldName} / ${roomName}. Посилання можна скопіювати у «Закладках».`); setConsoleTab('log'); setChatText(''); return; }
    if (online.chat(text,recipient||undefined)) { setChatText(''); online.typing(false); }
  }
  async function toggleFullscreen() { try { if (document.fullscreenElement) await document.exitFullscreen(); else await shell.current?.requestFullscreen(); } catch { log('Повноекранний режим недоступний у цьому браузері.'); } }

  const mainMenu = <nav className="menubar" aria-label="Головне меню">
      <button data-testid="worlds" onClick={() => openPanel('worlds')} disabled={!data}>Світи</button>
      <button data-testid="portals" onClick={() => openPanel('portals')} disabled={!data}>Переходи</button>
      <button data-testid="avatar" onClick={() => { setDraftName(profile.name); setDraftAvatar(profile.avatarId); setDraftOutfit(profile.outfit ?? {}); openPanel('avatar'); }}>Персонаж</button>
      <button data-testid="actions" onClick={() => openPanel('actions')} disabled={!data}>Дії</button>
      <button data-testid="bookmarks" onClick={() => openPanel('bookmarks')}>Закладки</button>
      <button data-testid="people" onClick={() => openPanel('people')}>Люди й кімнати</button>
      <button data-testid="map" onClick={() => openPanel('map')} disabled={!data}>Карта</button>
      <button data-testid="report" onClick={() => openPanel('report')} disabled={!data}>Імпорт</button>
      <button data-testid="help" onClick={() => openPanel('help')}>Керування</button>
      <button data-testid="settings" onClick={() => openPanel('settings')}>Налаштування</button>
      <button data-testid="account-open" onClick={()=>setAccountOpen(true)}>Акаунт і пошта</button>
      <button data-testid="classic-view" onClick={() => {setModern(false);setCameraMode('third');setCameraDistance(250);setFieldOfView(65);setChatHeight(110);setPixelated(true);}}>Класичний вигляд</button>
      <span className="menu-note">Оригінальні світи, новий браузерний клієнт</span>
    </nav>;

  if (error) return <main className="startup-screen"><div className="startup-card">
    <span className="wordmark">WORLDS</span><h1>Потрібні ресурси світу</h1><p>{error}</p>
    <p>У папці проєкту виконайте:</p><pre>docker compose --profile tools run --rm importer</pre>
    <button data-testid="retry-import" onClick={() => window.location.reload()}>Перевірити знову</button>
  </div></main>;

  return <main className={`player-shell ${modern?'modern':'classic'}${modern&&compact?' immersive':''}`} ref={shell}>
    <AccountPanel open={accountOpen} onClose={()=>setAccountOpen(false)} onIdentity={accountChanged}/>
    <header className="titlebar">
      <div className="app-title"><img className="classic-logo" src="/imported/ui/wlogo.gif" alt="" /><span>WorldsPlayer by Worlds Inc. <span className="title-secondary">— {worldName}</span></span></div>
      <span className="version-tag">{modern?'WORLDS  /  EXPEDITION':'LOCAL · v0.10'}</span>
    </header>



    <div className="addressbar"><button className="home-button" data-testid="home" aria-label="Ground Zero" title="Ground Zero" onClick={home} disabled={!data}>⌂</button><div className="history-buttons"><button data-testid="history-back" aria-label="Попередня кімната" onClick={() => historyStep(-1)} disabled={historyCursor <= 0}>‹</button><button data-testid="history-forward" aria-label="Наступна кімната" onClick={() => historyStep(1)} disabled={historyCursor >= history.length - 1}>›</button></div><span className="address-value">local://<span data-testid="current-world">{worldName}</span>/<strong data-testid="current-room">{roomName}</strong></span>
      {modern&&<button className="focus-mode" data-testid="focus-mode" aria-pressed={compact} onClick={()=>{setCompact(!compact);setSidebar(false);}}>{compact?'Показати панелі':'Сховати панелі'}</button>}
      <button data-testid="toggle-rooms" aria-expanded={sidebar} onClick={() => {if(modern&&compact)setCompact(false);setSidebar(!sidebar);}} className="rooms-toggle">Кімнати</button>
      <span className="local-badge" data-testid="connection-status">{online.status}</span>
    </div>

    <div className="workspace">
      <section className="view-column" aria-label="Перегляд світу">
        <div className="viewport" ref={host} data-testid="viewport" onPointerDown={()=>{if(sidebar)setSidebar(false);}}>
          {!data && <div className="loading-overlay"><span className="wordmark">WORLDS</span><p>Відкриваємо Ground Zero…</p></div>}
          {renderError && <div role="alert" className="render-error">{renderError}</div>}
          {data && !renderError && <>
            <div className="view-caption"><span className="caption-mark" /><span>{roomName}</span><span className="caption-sub">{worldName}</span></div>
            <div className="view-guide">WASD — рух <span>·</span> перетягніть для огляду</div>
            {modern&&<TravelStick viewer={viewer}/>}
            {minimap && roomId !== null && <RoomMap data={data} roomId={roomId} stats={stats} players={online.players} onPortal={id=>viewer.current?.goPortal(id)}/>}
          </>}
        </div>
        <div className="transport">
          <div className="direction-pad" aria-label="Рух у світі">
            {([['ArrowLeft', '↶', 'Повернути ліворуч'], ['KeyW', '▲', 'Уперед'], ['KeyS', '▼', 'Назад'], ['KeyA', '◀', 'Уліво'], ['KeyD', '▶', 'Управо'], ['ArrowRight', '↷', 'Повернути праворуч'], ...(!walking ? [['KeyQ', '−', 'Нижче'], ['KeyE', '+', 'Вище']] : [])]).map(([key, icon, label]) =>
              <button key={key} data-testid={`move-${key}`} aria-label={label}
                onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); viewer.current?.focus(); viewer.current?.setKey(key, true); }}
                onPointerUp={() => viewer.current?.setKey(key, false)}
                onPointerCancel={() => viewer.current?.setKey(key, false)}
                onLostPointerCapture={() => viewer.current?.setKey(key, false)}
                onKeyDown={event => { if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); viewer.current?.setKey(key, true); } }}
                onKeyUp={() => viewer.current?.setKey(key, false)}
                onBlur={() => viewer.current?.setKey(key, false)}>{icon}</button>)}
          </div>
          <button data-testid="reset-camera" onClick={() => { viewer.current?.resetCamera(); log('Камеру повернуто до початкової точки.'); }}>Початкова точка</button>
          <div className="transport-spacer" />
          <button data-testid="wireframe" aria-pressed={wireframe} onClick={() => setWireframe(!wireframe)}>Каркас</button>
          <button data-testid="pixelated" aria-pressed={modern?smoothPixels:pixelated} onClick={() => modern?setSmoothPixels(!smoothPixels):setPixelated(!pixelated)}>Ретро-текстури</button>
          <button data-testid="walking" aria-pressed={walking} onClick={() => setWalking(!walking)}>{walking ? 'Ходьба' : 'Політ'}</button>
          <button data-testid="animations" aria-pressed={animations} onClick={() => setAnimations(!animations)}>Анімації</button>
          <button data-testid="camera-mode" aria-pressed={cameraMode==='third'} onClick={()=>setCameraMode(cameraMode==='first'?'third':'first')}>{cameraMode==='first'?'Від 1-ї особи':'Від 3-ї особи'}</button>
          <button data-testid="minimap-toggle" aria-pressed={minimap} onClick={()=>setMinimap(!minimap)}>Мінікарта</button>
          <button data-testid="fullscreen" aria-pressed={fullScreen} onClick={()=>void toggleFullscreen()}>На весь екран</button>
        </div>
        <div className="chat-resize" data-testid="chat-resize" role="separator" aria-label="Змінити висоту чату" aria-orientation="horizontal" aria-valuemin={110} aria-valuemax={400} aria-valuenow={chatHeight} tabIndex={0}
          onPointerDown={event => { resizeChat.current = { y: event.clientY, height: chatHeight }; event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={event => { if (resizeChat.current) setChatHeight(Math.max(110, Math.min(400, resizeChat.current.height + resizeChat.current.y - event.clientY))); }}
          onPointerUp={() => { resizeChat.current = null; }} onPointerCancel={() => { resizeChat.current = null; }}
          onKeyDown={event => { if (['ArrowUp','ArrowDown'].includes(event.key)) { event.preventDefault(); setChatHeight(h => Math.max(110, Math.min(400, h + (event.key === 'ArrowUp' ? 20 : -20)))); } }} />
        <section className="event-console chat-console" style={{ height: `min(${chatHeight}px, 40dvh)` }} aria-label="Чат і журнал">
          {!modern&&<button className="classic-home" data-testid="classic-home" onClick={home} aria-label="Ground Zero"><img src="/imported/ui/wlogo.gif" alt="Worlds"/></button>}
          <div className="console-title"><div className="console-tabs"><button data-testid="chat-tab" aria-pressed={consoleTab === 'chat'} onClick={() => setConsoleTab('chat')}>Чат кімнати</button><button data-testid="log-tab" aria-pressed={consoleTab === 'log'} onClick={() => setConsoleTab('log')}>Журнал</button></div><div className="gesture-buttons">{[['wave', 'Помахати'], ['dance', 'Танець'], ['bow', 'Уклін']].map(([id, label]) => <button key={id} data-testid={`gesture-${id}`} onClick={() => { online.emote(id); }}>{label}</button>)}<button data-testid="away-toggle" aria-pressed={online.isAway} onClick={()=>online.away(!online.isAway)}>{online.isAway?'Повернувся':'Відійшов'}</button></div></div>
          {consoleTab === 'chat' ? <>
            {data?.avatars?.find(a=>a.id===profile.avatarId)?.kind==='skeletal'&&<div className="avatar-motion-bar"><select data-testid="avatar-motion" aria-label="Оригінальний рух або поза" value={avatarAnimation} onChange={event=>setAvatarAnimation(event.target.value)}><option value="idle">Спокій</option>{data.avatarAnimations?.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select><button data-testid="avatar-motion-play" onClick={()=>online.emote(avatarAnimation==='idle'?null:avatarAnimation)}>Рух</button><button data-testid="avatar-pose-hold" onClick={()=>online.emote(avatarAnimation==='idle'?null:avatarAnimation,true)}>Зберегти кінцеву позу</button><button data-testid="avatar-motion-stop" onClick={()=>online.emote(null)}>Стати рівно</button></div>}
            <div className="chat-messages" data-testid="chat-messages" ref={chatLog} role="log" aria-live="polite">
              {!visibleMessages.length && <p className="chat-empty">У цій кімнаті ще немає повідомлень. Відкрийте сайт в іншому браузері, щоб зустрітися.</p>}
              {visibleMessages.map(message => <p key={message.id} className={message.kind==='action'?'chat-action':message.to?'chat-private':''}><span className="chat-time">{new Date(message.at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}</span> <strong>{message.kind==='action'?'* ':''}{message.name}{message.to ? ` (приватно${message.recipientName?` → ${message.recipientName}`:''})` : ''}{message.kind==='action'?' ':':'}</strong> <span>{message.text}</span></p>)}
              {online.error && <p className="chat-error" role="alert">{online.error}</p>}
            </div>
            {emoji && <div className="emoji-picker" data-testid="emoji-picker">{['🙂','👋','❤️','😂','👍','🎉','🐧','🌍'].map((value, i) => <button key={value} data-testid={`emoji-${i}`} aria-label={`Додати ${value}`} onClick={() => { setChatText(t => (t + value).slice(0,500)); setEmoji(false); }}>{value}</button>)}</div>}
            {!!online.typingPlayers.length && <div className="typing-indicator" data-testid="typing-indicator">{online.players.filter(p=>online.typingPlayers.includes(p.id)&&!muted.includes(p.name)).map(p=>p.name).join(', ')} пише…</div>}
            <form className="chat-form" onSubmit={event => { event.preventDefault(); sendChat(); }}>
              <select data-testid="chat-recipient" aria-label="Одержувач повідомлення" value={recipient} onChange={event => setRecipient(event.target.value)}><option value="">Усім у кімнаті</option>{online.players.filter(p => p.id !== online.selfId).map(player => <option key={player.id} value={player.id}>{player.name}</option>)}</select>
              <input data-testid="chat-input" aria-label="Повідомлення" maxLength={500} placeholder="Текст або /help…" value={chatText} onChange={event => {setChatText(event.target.value); online.typing(!!event.target.value.trim());}} onBlur={()=>online.typing(false)} />
              <button data-testid="emoji-toggle" type="button" aria-label="Емодзі" aria-expanded={emoji} onClick={() => setEmoji(!emoji)}>☺</button>
              <button data-testid="chat-send" type="submit" disabled={!chatText.trim() || online.status !== 'Онлайн'}>Надіслати</button>
            </form>
          </> : <div className="console-lines" role="log" aria-live="polite">{events.map((event, i) => <div key={`${i}-${event}`}><span className="log-prefix">worlds:</span> {event}</div>)}</div>}
        </section>
      </section>

      <aside className={`sidebar ${sidebar ? 'sidebar-open' : ''}`} aria-label="Кімнати Ground Zero">
        {mainMenu}
        <div className="world-brand"><span className="world-orbit">W</span><div><strong>WORLDS</strong><span>{worldName}</span></div></div>
        <div className="sidebar-heading"><span>ДОСЛІДЖУВАТИ</span><span className="room-count">{worldRooms.length}</span></div>
        <div className="self-profile">{data?.avatars?.find(a=>a.id===profile.avatarId)?.kind==='skeletal'?<span className="profile-3d-icon" aria-label="3D-персонаж">♙</span>:<img src={data?.avatars?.find(a => a.id === profile.avatarId)?.url} alt="" />}<span data-testid="profile-name">{profile.name}</span><button data-testid="bookmark-current" aria-label="Зберегти кімнату" aria-pressed={roomId !== null && bookmarks.includes(roomId)} onClick={toggleBookmark}>☆</button></div>
        <label className="search-label"><span className="sr-only">Знайти кімнату</span><input data-testid="room-search" type="search" placeholder="Знайти кімнату…" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <div className="room-list" data-testid="room-list">
          {worldRooms.filter(room => room.name.toLowerCase().includes(query.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)).map(room =>
            <button key={room.id} data-testid={`room-${room.name}`} aria-current={room.id === roomId ? 'location' : undefined}
              onClick={() => { setRoomId(room.id); setSidebar(false); }} className={room.id === roomId ? 'room-active' : ''}>
              <span className="room-icon">◇</span><span>{room.name}</span>{room.id === roomId && <span className="room-here">тут</span>}
            </button>)}
          {data && !worldRooms.some(room => room.name.toLowerCase().includes(query.toLowerCase())) && <p className="empty-results">Кімнату не знайдено</p>}
        </div>
        <OnlineFriends accountId={accountId} refresh={accountOpen} roomId={roomId}
          onAccount={()=>setAccountOpen(true)}
          onVisit={id=>{setRoomId(id);setSidebar(false);}}
          onWhisper={name=>{
            const player=online.players.find(p=>p.name===name);
            if(!player){log('Друг уже вийшов із кімнати.');return;}
            setRecipient(player.id);setConsoleTab('chat');setSidebar(false);
          }}/>
        <details className="online-users" data-testid="online-users"><summary data-testid="online-users-toggle">У кімнаті: {online.players.length}</summary><ul>{online.players.map(player => <li key={player.id} data-testid={`player-${player.name}`}>
          <span>{player.name}{player.id === online.selfId ? ' (ви)' : ''}{player.away?' · відійшов':''}</span>{player.id !== online.selfId && <span className="player-actions"><button data-testid={`whisper-${player.name}`} onClick={() => { setRecipient(player.id); setConsoleTab('chat'); }}>Приватно</button><button data-testid={`mute-${player.name}`} aria-pressed={muted.includes(player.name)} onClick={() => toggleMute(player.name)}>{muted.includes(player.name) ? 'Читати' : 'Ігнорувати'}</button></span>}
        </li>)}</ul></details>
        <div className="import-summary"><span>ВІДНОВЛЕНО З АРХІВУ</span><strong>{activeReport?.modelsConverted ?? '—'} моделей <i>/</i> {activeReport?.texturesConverted ?? '—'} текстур</strong><button data-testid="import-details" onClick={() => openPanel('report')}>Деталі імпорту</button></div>
        <button className="rail-map" data-testid="rail-map" onClick={()=>openPanel('map')} disabled={!data} aria-label="Відкрити карту світів"><span className="rail-map-crop"><img src="/imported/ui/groundzero-map.gif" alt=""/></span><span>Universe Map</span></button>
      </aside>
    </div>

    <audio data-testid="world-music" ref={music} src={track || undefined} loop preload="none" onPlay={() => setMusicPlaying(true)} onPause={() => setMusicPlaying(false)} onError={() => log('Не вдалося відтворити вибраний запис.')} />
    {worldLoadError && <div role="alert" data-testid="world-load-error">{worldLoadError} <button data-testid="world-load-retry" onClick={() => setLoadAttempt(n => n + 1)}>Повторити завантаження</button></div>}
    <footer className="statusbar"><span className="status-ready" role="status" data-testid="world-loading">{worldLoading ? 'Завантаження світу…' : data && !renderError ? 'Локальний світ відкрито' : 'Завантаження…'}</span>
      <output data-testid="coordinates" aria-label="Координати">X {stats.position[0]} · Y {stats.position[1]} · Z {stats.position[2]}</output>
      <span className="render-stats" data-testid="render-stats">{stats.triangles.toLocaleString('uk-UA')} трикутників · {stats.fps} FPS</span>
    </footer>

    <dialog ref={dialogRef} data-testid="info-dialog" onCancel={event => { event.preventDefault(); closePanel(); }} onClick={event => { if (event.target === event.currentTarget) closePanel(); }}>
      <div className="dialog-title"><h1>{{ help: 'Керування світом', map: 'Оригінальна карта Ground Zero', report: 'Звіт відновлення', avatar: 'Ваш персонаж', portals: 'Переходи цієї кімнати', bookmarks: 'Ваші закладки', actions: 'Інтерактивні об’єкти', external: 'Посилання зі старого світу', worlds: 'Каталог світів', settings: 'Налаштування', people:'Люди й кімнати' }[panel ?? 'help']}</h1><button data-testid="close-dialog" aria-label="Закрити" onClick={closePanel}>×</button></div>
      <div className="dialog-body">
        {panel === 'people' && <><p data-testid="directory-total">У мережі: {online.directory?.online ?? 0}. Гостьові сеанси локального сервера.</p><label>Знайти кімнату або світ<input data-testid="people-search" type="search" value={peopleQuery} onChange={e=>setPeopleQuery(e.target.value)}/></label><div className="directory-list">{online.directory?.rooms.filter(r=>`${r.name} ${r.worldName}`.toLowerCase().includes(peopleQuery.toLowerCase())).sort((a,b)=>b.online-a.online||a.worldName.localeCompare(b.worldName)||a.name.localeCompare(b.name)).map(r=><button data-testid={`directory-room-${r.id}`} key={r.id} onClick={()=>{setRoomId(r.id);setQuery('');closePanel();}}><strong>{r.name}</strong><span>{r.worldName} · {r.online} гравців<code className="directory-world-id">{r.worldId}</code></span></button>)}</div>{!online.directory&&<p>Зачекайте підключення до сервера.</p>}</>}
        {panel === 'worlds' && <>
          <p>Імпортовано: {data?.worlds?.length ?? 1} світів, {data?.rooms.length ?? 0} кімнат. Каталог містить {data?.catalog?.length ?? 0} файлів архіву. Зауваження до ресурсів і відтворення наведені у звіті кожного світу.</p>
          <label className="catalog-search">Пошук світу<input data-testid="world-search" type="search" value={worldQuery} onChange={event => setWorldQuery(event.target.value)} placeholder="Назва або шлях у архіві…" /></label>
          <div className="world-catalog" data-testid="world-catalog">{data?.catalog?.filter(w => `${w.name} ${w.id}`.toLowerCase().includes(worldQuery.toLowerCase())).sort((a,b) => Number(b.status === 'ready') - Number(a.status === 'ready') || a.name.localeCompare(b.name)).map(w => <article key={w.id} className={`world-card world-${w.status}`}>
            <div><strong>{w.name}</strong><code>{w.id}</code><span>{w.status === 'ready' ? `${w.roomCount} кімнат · імпортовано${w.issueCount ? ` · зауважень: ${w.issueCount}` : ''}` : w.status === 'compatible' ? 'Формат прочитано; ресурси ще не імпортовані' : w.error?.includes('encrypted') ? 'Зашифровано: потрібен пароль extra.zip' : 'Потрібна додаткова підтримка формату'}</span></div>
            {w.status === 'ready' ? <button data-testid={`world-open-${w.id}`} onClick={() => visitWorld(w.id)}>Увійти</button> : <details><summary data-testid={`world-details-${w.id}`}>Докладніше</summary><p>{w.error ?? 'Деталі наведені у звіті імпорту.'}</p></details>}
          </article>)}</div>
          {!!data?.catalog && !data.catalog.some(w => `${w.name} ${w.id}`.toLowerCase().includes(worldQuery.toLowerCase())) && <p>Світи не знайдено.</p>}
        </>}
        {panel === 'settings' && <div className="settings-panel" data-world={currentWorldId}>
          <h2>Версія гри</h2>
          <div className="editions" role="group" aria-label="Версія гри">
            <button data-testid="edition-classic" aria-pressed={!modern} onClick={()=>setModern(false)}><strong>Класична</strong><span>WorldsPlayer · оригінальні аватари й текстури</span></button>
            <button data-testid="edition-modern" aria-pressed={modern} onClick={()=>setModern(true)}><strong>Сучасна</strong><span>Expedition · об’ємний пінгвін, плавний рух і нове світло</span></button>
          </div>
          <p>Вибір зберігається на цьому пристрої. Обидві версії використовують спільні кімнати й чат.</p>
          <h2>Камера і навігація</h2><label>Режим камери<select data-testid="camera-setting" value={cameraMode} onChange={e=>setCameraMode(e.target.value==='third'?'third':'first')}><option value="first">Від першої особи</option><option value="third">Від третьої особи</option></select></label><label>Поле зору: {fieldOfView}°<input data-testid="field-of-view" type="range" min="45" max="100" value={fieldOfView} onChange={e=>setFieldOfView(Number(e.target.value))}/></label><label>Відстань камери: {cameraDistance}<input data-testid="camera-distance" type="range" min="120" max="600" step="10" value={cameraDistance} onChange={e=>setCameraDistance(Number(e.target.value))}/></label><button data-testid="settings-minimap" aria-pressed={minimap} onClick={()=>setMinimap(!minimap)}>Мінікарта: {minimap?'увімкнена':'вимкнена'}</button><p>Мінікарта — спрощена проєкція стін і порталів із файлу кімнати. Рухомі об’єкти на ній не анімуються. Налаштування зберігаються у вашому браузері.</p>
          <h2>Оригінальний звук і музика</h2><button data-testid="sound-toggle" aria-pressed={sound} onClick={() => { const enabled = !sound; setSound(enabled); viewer.current?.setAudio(enabled, volume); if (enabled && track) void music.current?.play().catch(() => log('Не вдалося почати відтворення.')); }}>Звук: {sound ? 'увімкнений' : 'вимкнений'}</button>
          <label>Гучність <output>{Math.round(volume * 100)}%</output><input data-testid="sound-volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={event => { const next = Number(event.target.value); setVolume(next); saveStored('worlds-volume', next); }} /></label>
          {tracks.length ? <><label>Музика з папки цього світу<select data-testid="music-track" value={track} onChange={event => playTrack(event.target.value)}><option value="">Оберіть запис</option>{tracks.map(t => <option key={t.id} value={t.url}>{t.name}</option>)}</select></label><button data-testid="music-play" disabled={!track || !sound} onClick={() => { if (musicPlaying) music.current?.pause(); else void music.current?.play().catch(() => log('Не вдалося почати відтворення.')); }}>{musicPlaying ? 'Пауза музики' : 'Відтворити'}</button></> : <p>У цього світу немає імпортованих музичних записів. Спробуйте Avatar Gallery або AnimalHouse.</p>}
          <p className="dialog-note">Звук запускається після вашого дозволу. Музику обирайте тут; звуки оригінальних дій запускаються їхніми сенсорами. MIDI перетворено на WAV.</p>
          <h2>Чат</h2><label>Висота панелі: {chatHeight} px<input data-testid="chat-height" type="range" min="110" max="400" step="10" value={chatHeight} onChange={event => setChatHeight(Number(event.target.value))} /></label>
          <p>Панель також можна змінювати перетягуванням межі над чатом або стрілками на цій межі.</p>
          <label>Пошук у повідомленнях<input data-testid="chat-search" type="search" value={chatQuery} onChange={e=>setChatQuery(e.target.value)}/></label><button data-testid="chat-export" onClick={()=>downloadJson({world:currentWorldId,room:roomName,messages:visibleMessages},'worlds-chat.json')}>Завантажити видимий чат JSON</button><button data-testid="chat-clear" onClick={()=>online.clearMessages()}>Очистити лише мій екран</button><p>Команди: /me дія, /say текст, /w "ім’я з пробілами" текст, /wave, /dance, /bow, /afk, /back, /clear, /where, /help. Експорт містить лише видимі вам повідомлення поточного сеансу.</p>
          <h2>Ігноровані імена</h2><p>Повідомлення цих імен приховані лише у вашому браузері. Це локальний фільтр за іменем, а не блокування облікового запису.</p>{muted.length ? muted.map(name => <button key={name} data-testid={`unmute-${name}`} onClick={() => toggleMute(name)}>Знову читати: {name}</button>) : <p>Список порожній.</p>}
        </div>}
        {panel === 'help' && <><p>Натисніть на світ, щоб передати йому керування.</p><dl className="key-guide"><dt>W / S</dt><dd>Уперед / назад</dd><dt>A / D</dt><dd>Рух убік</dd><dt>← / →</dt><dd>Поворот камери</dd><dt>Миша / дотик</dt><dd>Перетягніть для огляду</dd><dt>Q / E</dt><dd>Нижче / вище в режимі «Політ»</dd><dt>Shift</dt><dd>Швидший рух</dd></dl><p>Крізь внутрішні портали можна пройти або натиснути на них. Меню «Переходи» показує доступні виходи. На інтерактивні об’єкти можна натискати; двері реагують на наближення.</p><p>«Ходьба» вмикає підлогу й гравітацію; «Політ» дозволяє вільний огляд. Чат працює між відкритими браузерами в одній кімнаті. У меню «Персонаж» змініть ім’я, оберіть 3D-аватар і приміряйте вбрання. Рухи й пози доступні над чатом; власного персонажа видно з камерою від третьої особи.</p><p className="dialog-note">Меню «Світи» відкриває каталог та імпортовані світи. Звук, музика й висота чату налаштовуються в «Налаштуваннях». Локальний сервер не підключений до історичної мережі Worlds.</p></>}
        {panel === 'avatar' && <form className="profile-form" onSubmit={async event => { event.preventDefault(); const next = { name: draftName.trim().slice(0, 24) || profile.name, avatarId: draftAvatar, outfit:data ? validOutfit(data,draftAvatar,draftOutfit) : {} }; if(await persistProfile(next))closePanel(); }}>
          <label>Ім’я у світі<input data-testid="profile-name-input" value={draftName} maxLength={24} required onChange={event => setDraftName(event.target.value)} /></label>
          <p>Оригінальні 3D-персонажі WorldsPlayer</p><div className="avatar-grid skeletal-grid">{data?.avatars?.filter(a=>a.kind==='skeletal').map(avatar => <button type="button" key={avatar.id} data-testid={`select-avatar-${avatar.id}`} aria-pressed={draftAvatar === avatar.id} onClick={() => {setDraftAvatar(avatar.id);setDraftOutfit({});setPreviewAnimation('idle');}}><span className="avatar-3d-icon" aria-hidden="true">♙</span><strong>{avatar.label}</strong><small>{avatar.joints} суглобів</small></button>)}</div>
          {data&&data.avatars?.find(a=>a.id===draftAvatar)?.kind==='skeletal'&&<div className="wardrobe-layout"><AvatarPreview data={data} avatarId={draftAvatar} outfit={draftOutfit} animation={previewAnimation}/><div className="wardrobe-options"><p>Гардероб: поєднуйте оригінальні частини сумісних персонажів.</p>{(Object.keys(avatarSlotLabels) as AvatarSlot[]).map(slot=><label key={slot}>{avatarSlotLabels[slot]}<select data-testid={`wardrobe-${slot}`} value={draftOutfit[slot]??draftAvatar} onChange={event=>setDraftOutfit(previous=>validOutfit(data,draftAvatar,{...previous,[slot]:event.target.value}))}>{data.avatars?.filter(a=>a.kind==='skeletal'&&a.bodyType===data.avatars?.find(v=>v.id===draftAvatar)?.bodyType).map(a=><option key={a.id} value={a.id}>{a.label}{a.id===draftAvatar?' · оригінал':''}</option>)}</select></label>)}<button type="button" data-testid="wardrobe-reset" onClick={()=>setDraftOutfit({})}>Повернути оригінальне вбрання</button><label>Приміряти рух<select data-testid="avatar-preview-animation" value={previewAnimation} onChange={event=>setPreviewAnimation(event.target.value)}><option value="idle">Спокій</option><option value="walk">Ходьба</option><option value="wave">Помахати</option><option value="bow">Уклін</option>{data.avatarAnimations?.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select></label><p className="wardrobe-note">Збережене вбрання видно іншим гравцям. У грі перемкніть камеру на вигляд від третьої особи, щоб побачити себе.</p></div></div>}
          <p>Аватари-зображення з оригінальної галереї:</p><div className="avatar-grid">{data?.avatars?.filter(a=>a.kind!=='skeletal').map(avatar => <button type="button" key={avatar.id} data-testid={`select-avatar-${avatar.id}`} aria-pressed={draftAvatar === avatar.id} onClick={() => {setDraftAvatar(avatar.id);setDraftOutfit({});}}><img src={avatar.url} alt="" /><span>{avatar.label}</span></button>)}</div>
          <button className="dialog-action" data-testid="save-profile" type="submit">Зберегти персонажа</button>
        </form>}
        {panel === 'portals' && <><p>Ці переходи зчитані з оригінального файлу кімнати. Натисніть вихід або пройдіть крізь нього у 3D-сцені.</p><div className="destination-list">{portalOptions.map(portal => <button data-testid={`portal-${portal.id}`} key={portal.id} disabled={!portal.available} onClick={() => { viewer.current?.goPortal(portal.id); closePanel(); }}><strong>{portal.room}</strong><span>{portal.name}{portal.world && ` · ${portal.world}`}{!portal.available && ' · світ або парний портал ще недоступний'}</span></button>)}</div>{!portalOptions.length && <p>У цієї кімнати немає підтримуваних переходів.</p>}</>}
        {panel === 'bookmarks' && <><button className="dialog-action" data-testid="bookmark-dialog-current" onClick={toggleBookmark}>{roomId !== null && bookmarks.includes(roomId) ? 'Прибрати поточну кімнату із закладок' : 'Зберегти поточну кімнату'}</button><div className="bookmark-tools"><button data-testid="share-place" onClick={()=>void sharePlace()}>Скопіювати місце</button><button data-testid="bookmarks-export" disabled={!data||!bookmarks.length} onClick={()=>data&&downloadJson(bookmarkFile(data,bookmarks),'worlds-bookmarks.json')}>Експорт закладок</button><label>Імпорт JSON<input data-testid="bookmarks-import" type="file" accept="application/json,.json" onChange={event=>{void importBookmarks(event.target.files?.[0]);event.target.value='';}}/></label></div><p data-testid="place-notice" className="place-notice" role="status">{placeNotice}</p><p>Посилання відкриває світ, кімнату й координати на цьому ж сервері. Закладки переносяться за назвами світів і кімнат, а не випадковими номерами.</p><div className="destination-list">{bookmarks.map(id => { const room = data?.rooms.find(r => r.id === id); return room && <div className="bookmark-row" key={id}><button data-testid={`bookmark-${id}`} aria-label={room.name} onClick={() => { setRoomId(id); closePanel(); }}>{room.name}<span>{data?.worlds?.find(w=>w.id===room.worldId)?.name??room.worldId}</span></button><button data-testid={`bookmark-remove-${id}`} aria-label={`Прибрати ${room.name}`} onClick={()=>{const next=bookmarks.filter(v=>v!==id);setBookmarks(next);saveStored('worlds-bookmarks',next);}}>×</button></div>; })}</div>{!bookmarks.length && <p>Збережених кімнат поки немає.</p>}</>}
        {panel === 'actions' && <><p>Дії цих об’єктів запускаються так само, як натискання на них у світі.</p><div className="destination-list">{actionOptions.map(action => <button key={action.id} data-testid={`action-${action.id}`} onClick={() => { viewer.current?.activateObject(action.id); closePanel(); }}>{action.name}</button>)}</div>{!actionOptions.length && <p>У цій кімнаті немає об’єктів із дією натискання. Автоматичні дії й анімації працюють окремо.</p>}</>}
        {panel === 'external' && <><p>Оригінальний об’єкт веде за адресою:</p><p className="external-address">{externalUrl}</p>{/^https?:\/\//i.test(externalUrl) && <a data-testid="open-external" href={externalUrl} target="_blank" rel="noopener noreferrer">Відкрити в новій вкладці</a>}<p>Стара адреса могла змінитися від часу створення світу.</p></>}
        {panel === 'map' && <><div className="original-map-crop"><img className="original-map" src="/imported/ui/groundzero-map.gif" alt="Оригінальна панель переходів між світами з архіву WorldsPlayer" /></div><p>Оригінальна панель переходів. Оберіть імпортований світ нижче або знайдіть інші в меню «Світи».</p><div className="destination-list">{data?.worlds?.map(w => <button key={w.id} data-testid={`map-world-${w.id}`} onClick={() => visitWorld(w.id)}>{w.name}<span>{w.rooms.length} кімнат · {w.id}</span></button>)}</div></>}
        {panel === 'report' && data && activeReport && <><p className="report-intro">Імпортовано справжні ресурси <strong>{activeReport.worldFile}</strong>. Старий клієнт і його сервери не запускаються.</p>
          <div className="report-grid"><div><strong>{activeReport.roomCount}</strong><span>кімнат</span></div><div><strong>{activeReport.objectCount}</strong><span>об’єктів</span></div><div><strong>{activeReport.modelsConverted}</strong><span>моделей</span></div><div><strong>{activeReport.texturesConverted}</strong><span>текстур</span></div></div>
          {activeReport.media && <p data-testid="media-report">Ресурсів зображень: {activeReport.media.resources}; декодованих кадрів і плиток: {activeReport.media.decodedFrames}; голограм із ракурсами: {activeReport.media.directionalHolograms}. MOV-плитки складаються в текстури, ракурси змінюються за напрямком камери, GIF/FLI відтворюються зі своїми затримками. Кнопка «Анімації» призупиняє часові анімації.</p>}
          <h2>Поточні можливості</h2><p>Каталог: {data.catalog?.length ?? 1} файлів; імпортовано {data.worlds?.length ?? 1} світів, {data.rooms.length} кімнат. Переходи між доступними світами, оригінальні звуки та основні дії підтримуються.</p><p>Оригінальних 3D-персонажів: {data.avatars?.filter(a=>a.kind==='skeletal').length??0}; анімацій: {data.avatarAnimations?.length??0}. Гардероб доступний у меню «Персонаж».</p><h2>Що ще потрібно відновити</h2><ul><li>Відсутні й пошкоджені ресурси, довільні коди аватарів та міміку.</li><li>Повну сумісність усіх об’єктів, фізику, глибокі взаємні відображення та нативне відео.</li><li>Акаунти, постійне збереження чату, пошту та редактор світів.</li></ul>
          <details data-testid="import-issues"><summary data-testid="import-issues-toggle">Зауваження імпорту ({activeReport.issues.length})</summary><ul className="issue-list">{activeReport.issues.map((issue, i) => <li key={i}><code>{issue.source}</code><span>{issue.detail}</span></li>)}</ul></details>
          <a data-testid="download-report" href="/imported/report.json" download="worlds-import-report.json">Завантажити звіт JSON</a>
        </>}
      </div>
    </dialog>
  </main>;
}

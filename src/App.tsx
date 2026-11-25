import { useEffect, useRef, useState } from 'react';
import { WorldViewer } from './WorldViewer';
import type { ViewStats, WorldData } from './types';
import { useRoomConnection } from './useRoomConnection';

const initialStats: ViewStats = { position: [0, 0, 0], meshes: 0, triangles: 0, fps: 0 };
type Panel = 'help' | 'map' | 'report' | 'avatar' | 'portals' | 'bookmarks' | 'actions' | 'external' | null;
function saved<T,>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; }
}

export function App() {
  const [data, setData] = useState<WorldData | null>(null);
  const [error, setError] = useState('');
  const [roomId, setRoomId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [stats, setStats] = useState(initialStats);
  const [panel, setPanel] = useState<Panel>(null);
  const [wireframe, setWireframe] = useState(false);
  const [pixelated, setPixelated] = useState(true);
  const [sidebar, setSidebar] = useState(false);
  const [events, setEvents] = useState<string[]>(['Запуск браузерного перегляду…']);
  const [renderError, setRenderError] = useState('');
  const [profile, setProfile] = useState(() => saved('worlds-profile', { name: `Гість-${Math.random().toString(16).slice(2, 6)}`, avatarId: 'penguin' }));
  const [draftName, setDraftName] = useState(profile.name);
  const [draftAvatar, setDraftAvatar] = useState(profile.avatarId);
  const [chatText, setChatText] = useState('');
  const [recipient, setRecipient] = useState('');
  const [consoleTab, setConsoleTab] = useState<'chat' | 'log'>('chat');
  const [walking, setWalking] = useState(true);
  const [animations, setAnimations] = useState(true);
  const [bookmarks, setBookmarks] = useState<number[]>(() => saved('worlds-bookmarks', []));
  const [history, setHistory] = useState<number[]>([]);
  const [historyCursor, setHistoryCursor] = useState(-1);
  const historyNavigation = useRef(false);
  const [portalOptions, setPortalOptions] = useState<{ id: number; name: string; room: string }[]>([]);
  const [actionOptions, setActionOptions] = useState<{ id: number; name: string }[]>([]);
  const [externalUrl, setExternalUrl] = useState('');
  const chatLog = useRef<HTMLDivElement>(null);
  const online = useRoomConnection(roomId, profile.name, profile.avatarId, stats);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<WorldViewer | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelTrigger = useRef<HTMLElement | null>(null);
  const roomName = data?.rooms.find(r => r.id === roomId)?.name ?? 'Завантаження';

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
        setRoomId(first.id);
        setEvents([`Імпортовано ${value.rooms.length} кімнат Ground Zero.`, 'Незалежний локальний сервер кімнат. Історична мережа Worlds не використовується.']);
      })
      .catch(reason => { if (!controller.signal.aborted) setError(String(reason.message ?? reason)); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!data || !host.current) return;
    try {
      const instance = new WorldViewer(host.current, data, {
        stats: setStats,
        portal: name => {
          const destination = data.rooms.find(room => room.name === name);
          if (destination) setRoomId(destination.id);
          else log(`Кімната ${name} недоступна в цьому імпорті.`);
        },
        status: log,
        avatar: () => setPanel('avatar'),
        external: url => { setExternalUrl(url); setPanel('external'); },
      });
      viewer.current = instance;
      return () => { instance.dispose(); viewer.current = null; };
    } catch (reason) {
      setRenderError(`Не вдалося запустити 3D. Увімкніть WebGL та апаратне прискорення браузера. ${String(reason)}`);
    }
  }, [data]);

  useEffect(() => {
    if (roomId === null) return;
    if (viewer.current?.currentRoomId !== roomId) viewer.current?.setRoom(roomId);
    setPortalOptions(viewer.current?.getPortals() ?? []);
    setActionOptions(viewer.current?.getActions() ?? []);
    setRecipient('');
    if (historyNavigation.current) historyNavigation.current = false;
    else {
      setHistory(previous => [...previous.slice(0, historyCursor + 1), roomId]);
      setHistoryCursor(previous => previous + 1);
    }
    log(`Відкрито кімнату: ${data?.rooms.find(r => r.id === roomId)?.name ?? roomId}.`);
  }, [roomId, data]);

  useEffect(() => { viewer.current?.setPeers(online.players, online.selfId); }, [online.players, online.selfId, roomId]);
  useEffect(() => { chatLog.current?.scrollTo({ top: chatLog.current.scrollHeight }); }, [online.messages]);
  useEffect(() => { viewer.current?.setWalking(walking); }, [walking]);
  useEffect(() => { viewer.current?.setAnimations(animations); }, [animations]);

  function historyStep(delta: number) {
    const next = historyCursor + delta;
    if (next < 0 || next >= history.length) return;
    historyNavigation.current = true; setHistoryCursor(next); setRoomId(history[next]);
  }

  function toggleBookmark() {
    if (roomId === null) return;
    const next = bookmarks.includes(roomId) ? bookmarks.filter(id => id !== roomId) : [...bookmarks, roomId];
    setBookmarks(next); localStorage.setItem('worlds-bookmarks', JSON.stringify(next));
  }

  useEffect(() => {
    viewer.current?.setWireframe(wireframe);
  }, [wireframe]);

  useEffect(() => {
    viewer.current?.setPixelated(pixelated);
  }, [pixelated]);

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
    if (reception && reception.id !== roomId) setRoomId(reception.id);
    else viewer.current?.resetCamera();
  }

  if (error) return <main className="startup-screen"><div className="startup-card">
    <span className="wordmark">WORLDS</span><h1>Потрібні ресурси світу</h1><p>{error}</p>
    <p>У папці проєкту виконайте:</p><pre>docker compose --profile tools run --rm importer</pre>
    <button data-testid="retry-import" onClick={() => window.location.reload()}>Перевірити знову</button>
  </div></main>;

  return <main className="player-shell">
    <header className="titlebar">
      <div className="app-title"><span className="app-icon" aria-hidden="true">W</span><span>WorldsPlayer <span className="title-secondary">/ Browser Restoration</span></span></div>
      <span className="version-tag">LOCAL · v0.2</span>
    </header>

    <nav className="menubar" aria-label="Головне меню">
      <button data-testid="home" onClick={home} disabled={!data}>Ground Zero</button>
      <button data-testid="portals" onClick={() => openPanel('portals')} disabled={!data}>Переходи</button>
      <button data-testid="avatar" onClick={() => { setDraftName(profile.name); setDraftAvatar(profile.avatarId); openPanel('avatar'); }}>Персонаж</button>
      <button data-testid="actions" onClick={() => openPanel('actions')} disabled={!data}>Дії</button>
      <button data-testid="bookmarks" onClick={() => openPanel('bookmarks')}>Закладки</button>
      <button data-testid="map" onClick={() => openPanel('map')} disabled={!data}>Карта</button>
      <button data-testid="report" onClick={() => openPanel('report')} disabled={!data}>Імпорт</button>
      <button data-testid="help" onClick={() => openPanel('help')}>Керування</button>
      <span className="menu-note">Оригінальні світи, новий браузерний клієнт</span>
    </nav>

    <div className="addressbar"><div className="history-buttons"><button data-testid="history-back" aria-label="Попередня кімната" onClick={() => historyStep(-1)} disabled={historyCursor <= 0}>‹</button><button data-testid="history-forward" aria-label="Наступна кімната" onClick={() => historyStep(1)} disabled={historyCursor >= history.length - 1}>›</button></div><span className="address-value">local://GroundZero/<strong data-testid="current-room">{roomName}</strong></span>
      <button data-testid="toggle-rooms" aria-expanded={sidebar} onClick={() => setSidebar(!sidebar)} className="rooms-toggle">Кімнати</button>
      <span className="local-badge" data-testid="connection-status">{online.status}</span>
    </div>

    <div className="workspace">
      <section className="view-column" aria-label="Перегляд світу">
        <div className="viewport" ref={host} data-testid="viewport">
          {!data && <div className="loading-overlay"><span className="wordmark">WORLDS</span><p>Відкриваємо Ground Zero…</p></div>}
          {renderError && <div role="alert" className="render-error">{renderError}</div>}
          {data && !renderError && <>
            <div className="view-caption"><span className="caption-mark" /><span>{roomName}</span><span className="caption-sub">GROUND ZERO</span></div>
            <div className="view-guide">WASD — рух <span>·</span> перетягніть для огляду</div>
          </>}
        </div>
        <div className="transport">
          <div className="direction-pad" aria-label="Рух у світі">
            {([['ArrowLeft', '↶', 'Повернути ліворуч'], ['KeyW', '▲', 'Уперед'], ['KeyS', '▼', 'Назад'], ['ArrowRight', '↷', 'Повернути праворуч']] as const).map(([key, icon, label]) =>
              <button key={key} data-testid={`move-${key}`} aria-label={label}
                onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); viewer.current?.focus(); viewer.current?.setKey(key, true); }}
                onPointerUp={() => viewer.current?.setKey(key, false)}
                onPointerCancel={() => viewer.current?.setKey(key, false)}
                onKeyDown={event => { if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); viewer.current?.setKey(key, true); } }}
                onKeyUp={() => viewer.current?.setKey(key, false)}
                onBlur={() => viewer.current?.setKey(key, false)}>{icon}</button>)}
          </div>
          <button data-testid="reset-camera" onClick={() => { viewer.current?.resetCamera(); log('Камеру повернуто до початкової точки.'); }}>Початкова точка</button>
          <div className="transport-spacer" />
          <button data-testid="wireframe" aria-pressed={wireframe} onClick={() => setWireframe(!wireframe)}>Каркас</button>
          <button data-testid="pixelated" aria-pressed={pixelated} onClick={() => setPixelated(!pixelated)}>Ретро-текстури</button>
          <button data-testid="walking" aria-pressed={walking} onClick={() => setWalking(!walking)}>{walking ? 'Ходьба' : 'Політ'}</button>
          <button data-testid="animations" aria-pressed={animations} onClick={() => setAnimations(!animations)}>Анімації</button>
        </div>
        <section className="event-console chat-console" aria-label="Чат і журнал">
          <div className="console-title"><div className="console-tabs"><button data-testid="chat-tab" aria-pressed={consoleTab === 'chat'} onClick={() => setConsoleTab('chat')}>Чат кімнати</button><button data-testid="log-tab" aria-pressed={consoleTab === 'log'} onClick={() => setConsoleTab('log')}>Журнал</button></div><div className="gesture-buttons">{[['wave', 'Помахати'], ['dance', 'Танець'], ['bow', 'Уклін']].map(([id, label]) => <button key={id} data-testid={`gesture-${id}`} onClick={() => online.emote(id)}>{label}</button>)}</div></div>
          {consoleTab === 'chat' ? <>
            <div className="chat-messages" data-testid="chat-messages" ref={chatLog} role="log" aria-live="polite">
              {!online.messages.length && <p className="chat-empty">У цій кімнаті ще немає повідомлень. Відкрийте сайт в іншому браузері, щоб зустрітися.</p>}
              {online.messages.map(message => <p key={message.id}><span className="chat-time">{new Date(message.at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}</span> <strong>{message.name}{message.to ? ' (приватно)' : ''}:</strong> <span>{message.text}</span></p>)}
              {online.error && <p className="chat-error" role="alert">{online.error}</p>}
            </div>
            <form className="chat-form" onSubmit={event => { event.preventDefault(); if (chatText.trim() && online.chat(chatText, recipient || undefined)) setChatText(''); }}>
              <select data-testid="chat-recipient" aria-label="Одержувач повідомлення" value={recipient} onChange={event => setRecipient(event.target.value)}><option value="">Усім у кімнаті</option>{online.players.filter(p => p.id !== online.selfId).map(player => <option key={player.id} value={player.id}>{player.name}</option>)}</select>
              <input data-testid="chat-input" aria-label="Повідомлення" maxLength={500} placeholder="Написати повідомлення…" value={chatText} onChange={event => setChatText(event.target.value)} />
              <button data-testid="chat-send" type="submit" disabled={!chatText.trim() || online.status !== 'Онлайн'}>Надіслати</button>
            </form>
          </> : <div className="console-lines" role="log" aria-live="polite">{events.map((event, i) => <div key={`${i}-${event}`}><span className="log-prefix">worlds:</span> {event}</div>)}</div>}
        </section>
      </section>

      <aside className={`sidebar ${sidebar ? 'sidebar-open' : ''}`} aria-label="Кімнати Ground Zero">
        <div className="world-brand"><span className="world-orbit">W</span><div><strong>WORLDS</strong><span>GROUND ZERO</span></div></div>
        <div className="sidebar-heading"><span>ДОСЛІДЖУВАТИ</span><span className="room-count">{data?.rooms.length ?? '—'}</span></div>
        <div className="self-profile"><img src={data?.avatars?.find(a => a.id === profile.avatarId)?.url} alt="" /><span data-testid="profile-name">{profile.name}</span><button data-testid="bookmark-current" aria-label="Зберегти кімнату" aria-pressed={roomId !== null && bookmarks.includes(roomId)} onClick={toggleBookmark}>☆</button></div>
        <label className="search-label"><span className="sr-only">Знайти кімнату</span><input data-testid="room-search" type="search" placeholder="Знайти кімнату…" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <div className="room-list" data-testid="room-list">
          {data?.rooms.filter(room => room.name.toLowerCase().includes(query.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)).map(room =>
            <button key={room.id} data-testid={`room-${room.name}`} aria-current={room.id === roomId ? 'location' : undefined}
              onClick={() => { setRoomId(room.id); setSidebar(false); }} className={room.id === roomId ? 'room-active' : ''}>
              <span className="room-icon">◇</span><span>{room.name}</span>{room.id === roomId && <span className="room-here">тут</span>}
            </button>)}
          {data && !data.rooms.some(room => room.name.toLowerCase().includes(query.toLowerCase())) && <p className="empty-results">Кімнату не знайдено</p>}
        </div>
        <details className="online-users" data-testid="online-users"><summary data-testid="online-users-toggle">У кімнаті: {online.players.length}</summary><ul>{online.players.map(player => <li key={player.id} data-testid={`player-${player.name}`}><span>{player.name}{player.id === online.selfId ? ' (ви)' : ''}</span>{player.id !== online.selfId && <button data-testid={`whisper-${player.name}`} onClick={() => { setRecipient(player.id); setConsoleTab('chat'); }}>Приватно</button>}</li>)}</ul></details>
        <div className="import-summary"><span>ВІДНОВЛЕНО З АРХІВУ</span><strong>{data?.report.modelsConverted ?? '—'} моделей <i>/</i> {data?.report.texturesConverted ?? '—'} текстур</strong><button data-testid="import-details" onClick={() => openPanel('report')}>Деталі імпорту</button></div>
      </aside>
    </div>

    <footer className="statusbar"><span className="status-ready">{data && !renderError ? 'Локальний світ відкрито' : 'Завантаження…'}</span>
      <output data-testid="coordinates" aria-label="Координати">X {stats.position[0]} · Y {stats.position[1]} · Z {stats.position[2]}</output>
      <span className="render-stats" data-testid="render-stats">{stats.triangles.toLocaleString('uk-UA')} трикутників · {stats.fps} FPS</span>
    </footer>

    <dialog ref={dialogRef} data-testid="info-dialog" onCancel={event => { event.preventDefault(); closePanel(); }} onClick={event => { if (event.target === event.currentTarget) closePanel(); }}>
      <div className="dialog-title"><h1>{{ help: 'Керування світом', map: 'Оригінальна карта Ground Zero', report: 'Звіт відновлення', avatar: 'Ваш персонаж', portals: 'Переходи цієї кімнати', bookmarks: 'Ваші закладки', actions: 'Інтерактивні об’єкти', external: 'Посилання зі старого світу' }[panel ?? 'help']}</h1><button data-testid="close-dialog" aria-label="Закрити" onClick={closePanel}>×</button></div>
      <div className="dialog-body">
        {panel === 'help' && <><p>Натисніть на світ, щоб передати йому керування.</p><dl className="key-guide"><dt>W / S</dt><dd>Уперед / назад</dd><dt>A / D</dt><dd>Рух убік</dd><dt>← / →</dt><dd>Поворот камери</dd><dt>Миша / дотик</dt><dd>Перетягніть для огляду</dd><dt>Q / E</dt><dd>Нижче / вище в режимі «Політ»</dd><dt>Shift</dt><dd>Швидший рух</dd></dl><p>Крізь внутрішні портали можна пройти або натиснути на них. Меню «Переходи» показує доступні виходи. На інтерактивні об’єкти можна натискати; двері реагують на наближення.</p><p>«Ходьба» вмикає підлогу й гравітацію; «Політ» дозволяє вільний огляд. Чат працює між відкритими браузерами в одній кімнаті. У меню «Персонаж» змініть ім’я та аватар.</p><p className="dialog-note">Відтворено основні дії Ground Zero. Зовнішні світи та оригінальні скелетні анімації аватарів ще не підтримуються. Локальний сервер не підключений до історичної мережі Worlds.</p></>}
        {panel === 'avatar' && <form className="profile-form" onSubmit={event => { event.preventDefault(); const next = { name: draftName.trim().slice(0, 24) || profile.name, avatarId: draftAvatar }; setProfile(next); localStorage.setItem('worlds-profile', JSON.stringify(next)); closePanel(); }}>
          <label>Ім’я у світі<input data-testid="profile-name-input" value={draftName} maxLength={24} required onChange={event => setDraftName(event.target.value)} /></label>
          <p>Оригінальні аватари-зображення з галереї WorldsPlayer:</p><div className="avatar-grid">{data?.avatars?.map(avatar => <button type="button" key={avatar.id} data-testid={`select-avatar-${avatar.id}`} aria-pressed={draftAvatar === avatar.id} onClick={() => setDraftAvatar(avatar.id)}><img src={avatar.url} alt="" /><span>{avatar.label}</span></button>)}</div>
          <button className="dialog-action" data-testid="save-profile" type="submit">Зберегти персонажа</button>
        </form>}
        {panel === 'portals' && <><p>Ці переходи зчитані з оригінального файлу кімнати. Натисніть вихід або пройдіть крізь нього у 3D-сцені.</p><div className="destination-list">{portalOptions.map(portal => <button data-testid={`portal-${portal.id}`} key={portal.id} onClick={() => { viewer.current?.goPortal(portal.id); closePanel(); }}><strong>{portal.room}</strong><span>{portal.name}</span></button>)}</div>{!portalOptions.length && <p>У цієї кімнати немає підтримуваних внутрішніх переходів.</p>}</>}
        {panel === 'bookmarks' && <><button className="dialog-action" data-testid="bookmark-dialog-current" onClick={toggleBookmark}>{roomId !== null && bookmarks.includes(roomId) ? 'Прибрати поточну кімнату із закладок' : 'Зберегти поточну кімнату'}</button><div className="destination-list">{bookmarks.map(id => { const room = data?.rooms.find(r => r.id === id); return room && <button data-testid={`bookmark-${id}`} key={id} onClick={() => { setRoomId(id); closePanel(); }}>{room.name}</button>; })}</div>{!bookmarks.length && <p>Збережених кімнат поки немає.</p>}</>}
        {panel === 'actions' && <><p>Дії цих об’єктів запускаються так само, як натискання на них у світі.</p><div className="destination-list">{actionOptions.map(action => <button key={action.id} data-testid={`action-${action.id}`} onClick={() => { viewer.current?.activateObject(action.id); closePanel(); }}>{action.name}</button>)}</div>{!actionOptions.length && <p>У цій кімнаті немає об’єктів із дією натискання. Автоматичні дії й анімації працюють окремо.</p>}</>}
        {panel === 'external' && <><p>Оригінальний об’єкт веде за адресою:</p><p className="external-address">{externalUrl}</p>{/^https?:\/\//i.test(externalUrl) && <a data-testid="open-external" href={externalUrl} target="_blank" rel="noopener noreferrer">Відкрити в новій вкладці</a>}<p>Стара адреса могла змінитися від часу створення світу.</p></>}
        {panel === 'map' && <><div className="original-map-crop"><img className="original-map" src="/imported/ui/groundzero-map.gif" alt="Оригінальна панель переходів між світами з архіву WorldsPlayer" /></div><p>Оригінальна панель переходів між світами. Її посилання ще не активні. Кімнати Ground Zero доступні у списку основного вікна.</p></>}
        {panel === 'report' && data && <><p className="report-intro">Імпортовано справжні ресурси <strong>{data.report.worldFile}</strong>. Старий клієнт і його сервери не запускаються.</p>
          <div className="report-grid"><div><strong>{data.report.roomCount}</strong><span>кімнат</span></div><div><strong>{data.report.objectCount}</strong><span>об’єктів</span></div><div><strong>{data.report.modelsConverted}</strong><span>моделей</span></div><div><strong>{data.report.texturesConverted}</strong><span>текстур</span></div></div>
          <h2>Поточні можливості</h2><p>Внутрішні портали, ходьба, основні дії, аватари-зображення та незалежний локальний чат працюють.</p><h2>Що ще потрібно відновити</h2><ul><li>Скелетні аватари, оригінальні пози та деякі MOV-текстури.</li><li>Вкладені види крізь кілька порталів і переходи до інших світів.</li><li>Акаунти, постійне збереження чату, пошту та редактор світів.</li></ul>
          <details data-testid="import-issues"><summary data-testid="import-issues-toggle">Зауваження імпорту ({data.report.issues.length})</summary><ul className="issue-list">{data.report.issues.map((issue, i) => <li key={i}><code>{issue.source}</code><span>{issue.detail}</span></li>)}</ul></details>
          <a data-testid="download-report" href="/imported/report.json" download="worlds-import-report.json">Завантажити звіт JSON</a>
        </>}
      </div>
    </dialog>
  </main>;
}

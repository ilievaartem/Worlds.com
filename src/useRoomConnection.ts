import {useVoice} from './useVoice';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarOutfit, ChatMessage, PlayerState, ViewStats } from './types';

export type ConnectedPlayer = PlayerState & { voice?:boolean; away?: boolean; typing?: boolean };
export type RoomChatMessage = ChatMessage & { roomId: number; kind?: 'say' | 'action'; recipientName?: string };
export interface RoomDirectory {
  online: number;
  rooms: { id: number; name: string; worldId?: string; worldName: string; online: number }[];
  worlds: { id: string; name: string; roomCount: number; online: number }[];
}

export function useRoomConnection(roomId: number | null, name: string, avatarId: string, stats: ViewStats, outfit: AvatarOutfit = {}, accountId='') {
  const [status, setStatus] = useState('Підключення…');
  const [players, setPlayers] = useState<ConnectedPlayer[]>([]);
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [directory, setDirectory] = useState<RoomDirectory | null>(null);
  const [error, setError] = useState('');
  const socket = useRef<WebSocket | null>(null);
  const latest = useRef({ roomId, name, avatarId, stats, outfit });
  const joinedRoom = useRef<number | null>(null);
  const displayedRoom = useRef<number | null>(null);
  const joinRequest = useRef(0);
  const lastTyping = useRef(0);
  const typingActive = useRef(false);
  latest.current = { roomId, name, avatarId, stats, outfit };
  const enabled = roomId !== null;

  function join(client: WebSocket) {
    const value = latest.current;
    if (value.roomId === null || client.readyState !== WebSocket.OPEN) return;
    if (joinedRoom.current !== value.roomId) {
      joinedRoom.current = null;
      typingActive.current = false;
      setStatus('Підключення…');
    }
    client.send(JSON.stringify({ type: 'join', roomId: value.roomId, name: value.name, avatarId: value.avatarId, outfit:value.outfit, requestId: ++joinRequest.current }));
  }

  useEffect(() => {
    displayedRoom.current = null;
    setMessages([]); setPlayers([]); setSelfId(null); setDirectory(null); setError('');
    if (!enabled) return;
    let closed = false, reconnect: ReturnType<typeof setTimeout>;
    const connect = () => {
      if (closed) return;
      setStatus('Підключення…');
      const client = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`);
      socket.current = client;
      const current = () => !closed && socket.current === client;
      client.onopen = () => { if (current()) join(client); };
      client.onmessage = event => {
        if (!current()) return;
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'joined' && value.self.roomId === latest.current.roomId && value.requestId === joinRequest.current) {
            joinedRoom.current = value.self.roomId;
            setSelfId(value.self.id);
            const history: RoomChatMessage[] = Array.isArray(value.history) ? value.history : [];
            const sameRoom = displayedRoom.current === value.self.roomId;
            // A profile update in the same room must not erase already received whispers.
            setMessages(previous => [...history, ...(sameRoom ? previous.filter(message => message.to) : [])]
              .filter((message, index, all) => all.findIndex(other => other.id === message.id) === index)
              .sort((a, b) => a.at - b.at).slice(-100));
            displayedRoom.current = value.self.roomId;
            setStatus('Онлайн'); setError('');
            const pose = latest.current.stats;
            if (pose.roomId === undefined || pose.roomId === value.self.roomId) {
              client.send(JSON.stringify({ type: 'pose', roomId: value.self.roomId, position: pose.position, yaw: pose.yaw ?? 0 }));
            }
          } else if(value.type==='voice-denied'){
            currentVoice.current.stop();setError('Голосовий канал недоступний або заповнений');
          } else if(value.type==='signal'&&value.roomId===latest.current.roomId&&joinedRoom.current===value.roomId){
            void currentVoice.current.receive(value);
          } else if (value.type === 'presence' && value.roomId === latest.current.roomId && joinedRoom.current === value.roomId) {
            setPlayers(value.players);
          } else if (value.type === 'chat' && value.message.roomId === latest.current.roomId && joinedRoom.current === value.message.roomId) {
            setMessages(previous => previous.some(message => message.id === value.message.id) ? previous : [...previous.slice(-99), value.message]);
          } else if (value.type === 'directory') setDirectory(value.directory);
          else if (value.type === 'error') setError(value.message);
        } catch { setError('Сервер надіслав некоректне повідомлення'); }
      };
      client.onclose = event => {
        if (!current()) return;
        joinedRoom.current = null;
        if (event.code === 4001) { displayedRoom.current = null; setMessages([]); }
        setStatus('Немає зв’язку. Перепідключення…'); setPlayers([]); setSelfId(null); setDirectory(null);
        reconnect = setTimeout(connect, 2000);
      };
      client.onerror = () => { if (current()) setError('Локальний сервер недоступний. Перевірте Docker Compose.'); };
    };
    connect();
    return () => { closed = true; clearTimeout(reconnect); joinedRoom.current = null; socket.current?.close(); };
  }, [enabled,accountId]);

  useEffect(() => {
    if (displayedRoom.current !== roomId) {
      setPlayers([]); setMessages([]); setSelfId(null);
      displayedRoom.current = null;
    }
    const client = socket.current;
    if (client?.readyState === WebSocket.OPEN && roomId !== null) join(client);
  }, [roomId, name, avatarId, JSON.stringify(outfit)]);

  useEffect(() => {
    if (socket.current?.readyState === WebSocket.OPEN && joinedRoom.current === latest.current.roomId &&
      (stats.roomId === undefined || stats.roomId === latest.current.roomId)) {
      socket.current.send(JSON.stringify({ type: 'pose', roomId: latest.current.roomId, position: stats.position, yaw: stats.yaw ?? 0 }));
    }
  }, [stats]);

  const send = useCallback((value: object) => {
    if (socket.current?.readyState !== WebSocket.OPEN || joinedRoom.current === null || joinedRoom.current !== latest.current.roomId) {
      setError('Зачекайте підключення до кімнати'); return false;
    }
    socket.current.send(JSON.stringify({ ...value, roomId: latest.current.roomId }));
    if ('type' in value && (value.type === 'chat' || value.type === 'action')) typingActive.current = false;
    setError(''); return true;
  }, []);
  const voice=useVoice(roomId,selfId,players,stats,send);
  const currentVoice=useRef(voice);currentVoice.current=voice;
  const action = (text: string) => send({ type: 'action', text });
  const chat = (text: string, to?: string) => {
    const input = text.trim();
    if (!input) { setError('Порожнє повідомлення'); return false; }
    if (/^\/me(?:\s|$)/i.test(input)) {
      if (to) { setError('Дія /me публічна. Спочатку оберіть загальний чат.'); return false; }
      const body = input.replace(/^\/me\s*/i, '');
      if (!body) { setError('Після /me напишіть дію'); return false; }
      return action(body);
    }
    if (/^\/(?:w|whisper)(?:\s|$)/i.test(input)) {
      const match = input.match(/^\/(?:w|whisper)\s+(?:"([^"]+)"|(\S+))\s+([\s\S]+)$/i);
      if (!match) { setError('Формат: /w "Ім’я гостя" повідомлення'); return false; }
      return send({ type: 'chat', text: match[3], toName: match[1] ?? match[2] });
    }
    if (/^\/say(?:\s|$)/i.test(input)) {
      const body = input.replace(/^\/say\s*/i, '');
      if (!body) { setError('Після /say напишіть повідомлення'); return false; }
      return send({ type: 'chat', text: body });
    }
    if (/^\/(?:wave|dance|bow)$/i.test(input)) return send({ type: 'emote', gesture: input.slice(1).toLowerCase() });
    if (/^\/(?:afk|back)$/i.test(input)) return send({ type: 'away', away: input.toLowerCase() === '/afk' });
    if (input.startsWith('/') && !input.startsWith('//')) {
      setError('Невідома команда. Доступні /me, /say, /w, /wave, /dance, /bow, /afk, /back. Для тексту з / використайте //.'); return false;
    }
    return send({ type: 'chat', text: input.startsWith('//') ? input.slice(1) : input, to });
  };
  const typing = (active: boolean) => {
    const now = Date.now();
    if (active && typingActive.current && now - lastTyping.current < 1200) return;
    if (!active && !typingActive.current) return;
    if (send({ type: 'typing', typing: active })) { lastTyping.current = now; typingActive.current = active; }
  };
  return { voice, status, players, messages, selfId, directory, error, chat, action, typing,
    clearMessages: () => setMessages([]),
    typingPlayers: players.filter(player => player.id !== selfId && player.typing).map(player => player.id),
    isAway: players.some(player => player.id === selfId && player.away),
    away: (away: boolean) => send({ type: 'away', away }),
    emote: (gesture: string | null, hold = false) => send({ type: 'emote', gesture, hold }),
  };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, PlayerState, ViewStats } from './types';

export function useRoomConnection(roomId: number | null, name: string, avatarId: string, stats: ViewStats) {
  const [status, setStatus] = useState('Підключення…');
  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const socket = useRef<WebSocket | null>(null);
  const latest = useRef({ roomId, name, avatarId, stats });
  latest.current = { roomId, name, avatarId, stats };
  const enabled = roomId !== null;

  useEffect(() => {
    if (!enabled) return;
    let closed = false, reconnect: ReturnType<typeof setTimeout>;
    const connect = () => {
      if (closed) return;
      setStatus('Підключення…');
      const client = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`);
      socket.current = client;
      client.onopen = () => {
        const value = latest.current;
        client.send(JSON.stringify({ type: 'join', roomId: value.roomId, name: value.name, avatarId: value.avatarId }));
        setStatus('Онлайн'); setError('');
      };
      client.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'joined' && value.self.roomId === latest.current.roomId) {
            setSelfId(value.self.id); setMessages(value.history);
            const pose = latest.current.stats;
            client.send(JSON.stringify({ type: 'pose', position: pose.position, yaw: pose.yaw ?? 0 }));
          } else if (value.type === 'presence' && value.roomId === latest.current.roomId) setPlayers(value.players);
          else if (value.type === 'chat' && value.message.roomId === latest.current.roomId) setMessages(previous => [...previous.slice(-99), value.message]);
          else if (value.type === 'error') setError(value.message);
        } catch { setError('Сервер надіслав некоректне повідомлення'); }
      };
      client.onclose = () => {
        if (closed) return;
        setStatus('Немає зв’язку. Перепідключення…'); setPlayers([]); setSelfId(null);
        reconnect = setTimeout(connect, 2000);
      };
      client.onerror = () => { setError('Локальний сервер недоступний. Перевірте Docker Compose.'); };
    };
    connect();
    return () => { closed = true; clearTimeout(reconnect); socket.current?.close(); };
  }, [enabled]);

  useEffect(() => {
    setPlayers([]);
    setMessages([]);
    const client = socket.current;
    if (client?.readyState === WebSocket.OPEN && roomId !== null) client.send(JSON.stringify({ type: 'join', roomId, name, avatarId }));
  }, [roomId, name, avatarId]);

  useEffect(() => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify({ type: 'pose', position: stats.position, yaw: stats.yaw ?? 0 }));
  }, [stats]);

  const send = useCallback((value: object) => {
    if (socket.current?.readyState !== WebSocket.OPEN) { setError('Зачекайте підключення до сервера'); return false; }
    socket.current.send(JSON.stringify(value)); setError(''); return true;
  }, []);
  return { status, players, messages, selfId, error,
    chat: (text: string, to?: string) => send({ type: 'chat', text, to }),
    emote: (gesture: string) => send({ type: 'emote', gesture }),
  };
}

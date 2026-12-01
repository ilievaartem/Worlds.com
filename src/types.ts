export interface LegacyObject {
  id: number;
  type: string;
  sourceWorldId?: string;
  worldId?: string | null;
  farWorldId?: string | null;
  vertices?: number[];
  movie?: string;
  audioUrl?: string | null;
  volume?: number;
  repeat?: number;
  continuous?: boolean;
  stopDistance?: number;
  attenuate?: boolean;
  sourcePosition?: [number, number, number];
  target?: number;
  targetName?: string;
  targetRoom?: string | null;
  property?: string;
  value?: string | boolean | number;
  valuePoint?: number | null;
  nextAction?: number;
  singleTrigger?: boolean;
  perFrame?: number;
  openSoundUrl?: string | null;
  closeSoundUrl?: string | null;
  name?: string;
  matrix?: number[];
  flags?: number;
  children?: number[];
  handlers?: number[];
  actions?: number[];
  material?: number;
  textureUrl?: string | null;
  texture?: string | null;
  color?: number[];
  opacity?: number;
  embeddedTexture?: number;
  text?: string;
  font?: string;
  size?: number;
  foreground?: number;
  background?: number;
  u?: number;
  v?: number;
  uOff?: number;
  vOff?: number;
  xDim?: number;
  yDim?: number;
  heights?: number[];
  xTile?: number;
  yTile?: number;
  xTileOffset?: number;
  yTileOffset?: number;
  url?: string;
  xyz?: number[];
  spawn?: number;
  axis?: number;
  angle?: number;
  environment?: number;
  sky?: number | null;
  farRoom?: string;
  farWorld?: string;
  farPosition?: number[];
  farPortal?: number;
  farPortalName?: string;
  farSideIsPortal?: boolean;
  farAngle?: number;
  keyToCheck?: number;
  start?: number;
  end?: number;
  triggerIn?: boolean;
  triggerOut?: boolean;
  silentTeleport?: boolean;
  cycleTime?: number;
  cycles?: number;
  infinite?: boolean;
  loopCount?: number;
  frameUrls?: string[];
  extentPoint?: number;
  startPoint?: number;
  extentScale?: number;
  startScale?: number;
  extentSpin?: number;
  startSpin?: number;
  extentRotation?: number;
  startRotation?: number;
  killOthers?: boolean;
  targetVisible?: boolean;
  targetBumpable?: boolean;
  duration?: number;
  coords?: number;
  room?: string;
  world?: string;
  defaultCoordinates?: boolean;
  destination?: string;
  action?: string;
  ax?: number;
  ay?: number;
  az?: number;
}

export interface ModelBatch {
  doubleSided?: boolean;
  positions: number[];
  uvs: number[];
  color: number[];
  texture: string | null;
  opacity: number;
}

export interface ImportReport {
  worldFile: string;
  worldSha256: string;
  objectCount: number;
  roomCount: number;
  texturesConverted: number;
  modelsConverted: number;
  modelCount: number;
  catalogWorlds?: number;
  importedWorlds?: number;
  totalRooms?: number;
  audioConverted?: number;
  limitations: string[];
  issues: { kind: string; source: string; detail: string }[];
}

export interface WorldData {
  name: string;
  defaultRoom: string;
  rooms: { id: number; name: string; worldId?: string }[];
  worlds?: { id: string; name: string; defaultRoom: string; rooms: number[]; report: ImportReport }[];
  catalog?: { id: string; name: string; status: 'ready' | 'compatible' | 'unsupported'; roomCount?: number; error?: string }[];
  audioTracks?: { id: string; name: string; worldId: string; url: string }[];
  graph: { root: number; objects: Record<string, LegacyObject>; versions: Record<string, number> };
  models: Record<string, { batches: ModelBatch[]; unsupportedCommands: string[] } | null>;
  report: ImportReport;
  avatars?: { id: string; label: string; url: string; source: string; aspect?: number }[];
}

export interface ViewStats {
  roomId?: number;
  position: [number, number, number];
  meshes: number;
  triangles: number;
  fps: number;
  yaw?: number;
}

export interface PlayerState {
  id: string; name: string; avatarId: string; roomId: number;
  position: [number, number, number]; yaw: number;
  gesture?: string | null; gestureUntil?: number;
}
export interface ChatMessage {
  id: string; senderId: string; name: string; text: string; at: number; to?: string | null;
}

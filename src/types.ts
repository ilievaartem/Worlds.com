export interface LegacyObject {
  id: number;
  type: string;
  sourceWorldId?: string;
  invalidTransform?: boolean;
  lightPosition?: number;
  lightColor?: number;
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
  sideUrls?: string[];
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
  setsAvatar?: boolean;
  avatarUrl?: string;
  defaultCoordinates?: boolean;
  destination?: string;
  action?: string;
  ax?: number;
  ay?: number;
  az?: number;
  xCenter?: number;
  yCenter?: number;
  zCenter?: number;
  waitState?: number;
}

export interface ModelBatch {
  doubleSided?: boolean;
  positions: number[];
  uvs: number[];
  color: number[];
  texture: string | null;
  opacity: number;
}

export type AvatarSlot = 'upper' | 'lower' | 'shoes' | 'head';
export type AvatarOutfit = Partial<Record<AvatarSlot, string>> & {accent?:string;pack?:'none'|'trail';boots?:'alpine'|'ember'|'polar';trousers?:'alpine'|'ember'|'polar';suit?:'alpine'|'ember'|'polar'};
export interface AvatarDefinition {
  id: string; label: string; source: string; url?: string; aspect?: number;
  kind?: 'skeletal'; modelUrl?: string; bodyType?: string; joints?: number;
  animations?: Record<string, string>;
}
export interface AvatarModel {
  schema: number; source: string;
  nodes: { tag: number; joint?: string | null; parent: number | null; position: number[];
    scale?: number[]; batches: ModelBatch[] }[];
}
export interface AvatarClip {
  figure: string; root: string; duration: number;
  tracks: { joint: string; times: number[]; values: number[]; size: number }[];
  globals: { times: number[]; values: number[]; size: number }[];
}
export interface AvatarAnimation {
  id: string; label: string; duration: number; url: string; source: string;
}

export interface ImportReport {
  media?: {resources:number; decodedFrames:number; timedResources:number; directionalHolograms:number};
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
  issueCount?: number;
  emptyModels?: number;
  avatarRestoration?: { models:number; animations:number; issues:{source:string;detail:string}[]; aliasRecovery:string };
  limitations: string[];
  issues: { kind: string; source: string; detail: string }[];
}

export interface WorldData {
  textureAnimations?: Record<string, TextureSequence>;
  name: string;
  defaultRoom: string;
  rooms: { id: number; name: string; worldId?: string }[];
  worlds?: { id: string; name: string; defaultRoom: string; rooms: number[]; report: ImportReport; assetUrl?: string; eager?: boolean; baseline?: boolean }[];
  catalog?: { id: string; name: string; status: 'ready' | 'compatible' | 'unsupported'; roomCount?: number; issueCount?: number; error?: string }[];
  audioTracks?: { id: string; name: string; worldId: string; url: string }[];
  graph: { root: number; objects: Record<string, LegacyObject>; versions: Record<string, number> };
  models: Record<string, { batches: ModelBatch[]; unsupportedCommands: string[] } | null>;
  report: ImportReport;
  avatars?: AvatarDefinition[];
  avatarAnimations?: AvatarAnimation[];
  avatarSlots?: Record<AvatarSlot, number[]>;
}

export interface TextureSequence {
  frames: string[];
  durations: number[];
  loop: number;
  format: string;
}

export interface ViewStats {
  crouch?:number; air?:boolean;
  roomId?: number;
  position: [number, number, number];
  meshes: number;
  triangles: number;
  fps: number;
  yaw?: number;
}

export interface PlayerState {
  crouch?:number; air?:boolean;
  away?:boolean;
  presence?:'active'|'idle'|'away'|'afk'|'dnd';
  gestureLoop?:boolean;
  gestureSpeed?:number;
  id: string; name: string; avatarId: string; roomId: number;
  position: [number, number, number]; yaw: number;
  gesture?: string | null; gestureUntil?: number;
  outfit?: AvatarOutfit; gestureStarted?: number;
}
export interface ChatMessage {
  id: string; senderId: string; name: string; text: string; at: number; to?: string | null;
}

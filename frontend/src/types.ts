export type MediaType = 'video' | 'audio' | 'text';
export interface Ingredient {
  name: string;
  baseGramsOrMl: number | null;
  unit: string;
}
export interface Cue {
  id: string;
  stageId: string;
  wordTimed?: boolean;
  timestampSec: number;
  vaguePhrase: string;
  issueType: string;
  beginnerTranslation: string;
  estimatedMeasure: string;
  humanNote: string;
  status: 'needs-check' | 'family-verified';
}
export interface Stage {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  estimatedTime: boolean;
  frameUrl: string;
  frameTime: number | null;
  pickedByCook?: boolean;
  completed: boolean;
  transcriptExcerpt: string;
}
export interface Summary {
  id: string;
  title: string;
  cookName: string;
  mediaType: MediaType;
  revision: number;
  createdAt: string;
  stepCount: number;
  openCues: number;
  thumbnail: string;
}
export interface Recipe extends Omit<Summary, 'stepCount' | 'openCues' | 'thumbnail'> {
  memory?: string;
  cover?: string;
  link?: string;
  voice?: string;
  movie?: string;
  language: string;
  baseServings: number;
  videoDurationSec: number;
  videoUrl: string;
  audioUrl: string;
  ingredients: Ingredient[];
  stages: Stage[];
  cues: Cue[];
  waveformPeaks: number[];
  trace: { step: string; detail: string; latencyMs: number }[];
  reviewQuestion: string;
}
export interface Status {
  mode: 'browser' | 'aws-live' | 'local-strands' | 'localstack';
  accessRequired: boolean;
  storage: string;
  s3Enabled: boolean;
  localSpeech?: boolean;
  transcribeAvailable: boolean;
  bedrockConfigured: boolean;
  pollyAvailable: boolean;
  region: string;
  strandsVersion: string;
}
export type Navigate = (dest: string, replace?: boolean) => void;
export type Update = (endpoint: string, body?: unknown) => Promise<void>;

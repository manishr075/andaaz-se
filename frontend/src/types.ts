export type ExecutionMode = 'demo' | 'local-strands' | 'aws-live';
export type MediaType = 'video' | 'audio' | 'text';
export type CueStatus = 'aligned' | 'needs-check' | 'family-verified';
export type CueSource = 'audio' | 'gesture-inferred' | 'both' | 'human-verified';

export interface Ingredient {
  id: string;
  name: string;
  hindiName: string;
  baseGramsOrMl: number;
  unit: string;
  displayApprox: string;
  vaguePhrase?: string;
  note: string;
}

export interface AmbiguityCue {
  id: string;
  stageId: string;
  timestampSec: number;
  endSec: number;
  spokenHindi: string;
  spokenEnglish: string;
  vaguePhrase: string;
  issueType: 'unmeasured-quantity' | 'visual-doneness' | 'aroma-cue' | 'heat-control' | 'gesture-missed';
  visualEvidence: string;
  beginnerTranslation: string;
  estimatedMeasure: string;
  confidence: number;
  source: CueSource;
  status: CueStatus;
  frameUrl: string;
  previousFrameUrl?: string;
  humanNote?: string;
}

export interface RecipeStage {
  id: string;
  index: number;
  code: string;
  title: string;
  shortTitle: string;
  startSec: number;
  endSec: number;
  durationLabel: string;
  flameLevel: 'Prep' | 'Low' | 'Medium-Low' | 'Medium' | 'Finish';
  heatPercent: number;
  keyVisualCheck: string;
  dontSkipWarning: string;
  transcriptExcerpt: string;
  frameUrl: string;
  completed?: boolean;
  cueIds: string[];
}

export interface TraceEvent {
  id: string;
  step: string;
  agent: 'Transcribe' | 'FrameAligner' | 'StrandsAgent' | 'PolicyCheck' | 'HumanLoop' | 'S3' | 'DynamoDB' | 'Polly';
  detail: string;
  timestamp: string;
  status: 'ok' | 'warn' | 'demo';
  latencyMs: number;
}

export interface RecipeSession {
  id: string;
  title: string;
  subtitle: string;
  cookName: string;
  recordedFor: string;
  city: string;
  mediaType?: MediaType;
  baseServings: number;
  totalPrepLabel: string;
  videoDurationSec: number;
  videoUrl: string;
  audioUrl?: string;
  language: string;
  isDemoData: boolean;
  dataLabel: string;
  createdAt: string;
  executionMode: ExecutionMode;
  ingredients: Ingredient[];
  stages: RecipeStage[];
  cues: AmbiguityCue[];
  waveformPeaks: number[];
  trace: TraceEvent[];
  awsContext: {
    s3Bucket?: string;
    s3Key?: string;
    transcribeJobName?: string;
    dynamoTable?: string;
    region: string;
    strandsModel: string;
  };
}

export interface AwsStatus {
  backendConnected: boolean;
  mode: ExecutionMode;
  strandsInstalled: boolean;
  strandsVersion: string;
  bedrockConfigured: boolean;
  awsCredentialsPresent: boolean;
  localstackDetected: boolean;
  s3Bucket: string;
  dynamoTable: string;
  region: string;
  pollyAvailable: boolean;
  transcribeAvailable: boolean;
  disclaimer: string;
}

export type AppRoute = 'home' | 'workspace' | 'create' | 'card' | 'architecture' | 'demo-kit';

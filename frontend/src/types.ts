export type ExecutionMode = 'demo' | 'local-strands' | 'aws-live';
export type CueStatus = 'aligned' | 'needs-check' | 'family-verified';
export type CueSource = 'audio' | 'gesture-inferred' | 'both' | 'human-verified';

export interface Ingredient {
  id: string;
  name: string;
  hindiName: string;
  baseGramsOrMl: number;
  unit: string;
  displayApprox: string; // e.g., "2.5 tbsp" or "4 cups"
  vaguePhrase?: string;  // e.g., "thoda sa"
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
  confidence: number; // 0..1
  source: CueSource;
  status: CueStatus;
  frameUrl: string;
  previousFrameUrl?: string;
  humanNote?: string;
}

export interface RecipeStage {
  id: string;
  index: number;
  code: string;        // e.g. "STG-01"
  title: string;
  shortTitle: string;
  startSec: number;
  endSec: number;
  durationLabel: string;
  flameLevel: 'Prep' | 'Low' | 'Medium-Low' | 'Medium' | 'Finish';
  heatPercent: number; // 0..100 for radar visual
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
  baseServings: number;
  totalPrepLabel: string;
  videoDurationSec: number;
  videoUrl: string;
  language: string;
  isDemoData: boolean;
  dataLabel: string;
  createdAt: string;
  executionMode: ExecutionMode;
  ingredients: Ingredient[];
  stages: RecipeStage[];
  cues: AmbiguityCue[];
  waveformPeaks: number[]; // normalized 0..1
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

export type ActivePerspective = 'split' | 'dadi' | 'cook';
export type ActiveTab = 'workspace' | 'upload' | 'card' | 'architecture' | 'demo-kit';

export type Channel = 'paste' | 'share' | 'screenshot' | 'screen' | 'sample';

export type Level = 'high' | 'caution' | 'no_known_signs';

export type PlaybookId =
  | 'digital_arrest'
  | 'courier_parcel'
  | 'kyc_bank'
  | 'job_task'
  | 'investment'
  | 'unknown';

export type SignalId =
  | 'authority_impersonation'
  | 'legal_threat'
  | 'urgency'
  | 'secrecy_isolation'
  | 'payment_request'
  | 'credential_request'
  | 'remote_access_app'
  | 'suspicious_link'
  | 'apk_download'
  | 'upfront_fee'
  | 'unrealistic_return'
  | 'video_call_demand'
  | 'account_block_threat';

export interface Signal {
  id: SignalId;
  evidence: string;
}

export interface Entities {
  phones: string[];
  upiIds: string[];
  domains: string[];
  claimedOrg?: string;
}

export interface AiAssessment {
  risk: number;
  playbook: PlaybookId;
  stageId: string | null;
  signals: Signal[];
  explanation: string;
}

export interface Analysis {
  score: number;
  level: Level;
  playbook: PlaybookId;
  stageId: string | null;
  signals: Signal[];
  nextMove: string;
  action: string;
  explanation?: string;
  aiUsed: boolean;
}

export interface TrailEvent {
  id: string;
  createdAt: number;
  channel: Channel;
  redactedText: string;
  textHash?: string;
  entities: Entities;
  analysis: Analysis;
}

export interface TrailResult {
  score: number;
  level: Level;
  linked: TrailEvent[];
}

export interface LocalAnalysisResult {
  analysis: Analysis;
  entities: Entities;
  redactedText: string;
}

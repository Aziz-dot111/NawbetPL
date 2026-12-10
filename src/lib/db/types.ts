export type QueueStatus =
  | "waiting"
  | "called"
  | "in_progress"
  | "done"
  | "no_show"
  | "cancelled";

export interface Doctor {
  id: string;
  user_id: string | null;
  full_name: string;
  specialty: string;
  slug: string;
  daily_code: string;
  daily_code_date: string;
  queue_open: boolean;
  avg_minutes: number;
  is_admin: boolean;
  created_at: string;
}

export interface PublicDoctor {
  id: string;
  full_name: string;
  specialty: string;
  slug: string;
  queue_open: boolean;
  avg_minutes: number;
}

export interface QueueEntry {
  id: string;
  doctor_id: string;
  queue_date: string;
  number: number;
  first_name: string;
  last_name: string;
  status: QueueStatus;
  patient_uid: string;
  created_at: string;
  called_at: string | null;
  finished_at: string | null;
}

export interface PatientQueueStatusResponse {
  doctor: PublicDoctor;
  codeValid: boolean;
  currentNumber: number | null;
  waitingCount: number;
  myEntry: {
    id: string;
    number: number;
    first_name: string;
    last_name: string;
    status: QueueStatus;
    aheadCount: number;
    estimatedWaitMinutes: number;
    called_at: string | null;
  } | null;
}

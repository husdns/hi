export class ApiError extends Error {
  constructor(public status: number, message: string, public field?: string) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method || (opts.body !== undefined ? 'POST' : 'GET');
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'x-requested-with': 'tuition-app' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت');
  }
  let data: any = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new CustomEvent('auth:expired'));
    throw new ApiError(res.status, data?.error || `خطأ ${res.status}`, data?.field);
  }
  return data as T;
}

// ---------- shared types ----------
export interface Subject { id: number; name: string; default_price: number; sort: number; active: number; used?: number }
export interface Grade { id: number; name: string; sort: number; active: number; used?: number }
export type Frequency = 'weekly' | 'biweekly' | 'monthly';
export type StudentStatus = 'active' | 'stopped' | 'completed';

export interface Settings {
  system_name: string; currency_name: string; currency_symbol: string; timezone: string; default_due_time: string; rounding: number;
  notify_enabled: boolean; remind_day_before: boolean; remind_hour_before: boolean; remind_at_due: boolean; remind_overdue: boolean;
  overdue_after_hours: number; overdue_repeat_daily: boolean; remind_custom_minutes: number;
  notify_payment: boolean; notify_completed: boolean; notify_new_student: boolean;
}

export interface Student {
  id: number; name: string; phone: string; grade_id: number | null; grade_name: string | null; subject_ids: number[];
  total_cost: number; discount: number; final_cost: number; installments_count: number; first_amount: number;
  first_due_date: string; pay_weekday: number; due_time: string; frequency: Frequency; notes: string; status: StudentStatus;
  reminders_enabled: number; paid_total: number; remaining: number; archived_at: number | null; created_at: number; updated_at: number;
  overdue_amount?: number; overdue_count?: number; due_today?: boolean;
  next?: { seq: number; amount: number; due_date: string; due_time: string } | null;
}

export interface Installment {
  id: number; seq: number; amount: number; due_date: string; due_time: string; due_at: number; note: string;
  paid_amount: number; is_paid: number; paid_at: string | null;
  student_id?: number; student_name?: string; phone?: string; grade_name?: string; total_count?: number; student_status?: string;
}
export interface Payment {
  id: number; student_id: number; amount: number; paid_on: string; method: string; note: string; created_at: number;
  created_by_name?: string; student_name?: string;
}
export interface Notification {
  id: number; type: string; student_id: number | null; installment_id: number | null; student_name: string | null;
  title: string; body: string; url: string; created_at: number; read_at: number | null; delivered: number; failed: number;
}
export interface Admin { id: number; username: string; name: string; role: 'owner' | 'admin' }

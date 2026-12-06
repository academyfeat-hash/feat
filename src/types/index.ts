export type AppRole = "super_admin" | "academy_admin" | "exco_member" | "coach" | "imam" | "parent" | "finance_officer";
export type AttStatus = "present" | "absent" | "late" | "excused";

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Administrator", academy_admin: "Academy Administrator", exco_member: "EXCO Member",
  coach: "Coach", imam: "Imam", parent: "Parent", finance_officer: "Finance Officer",
};

export interface Profile { id: string; full_name: string; email: string | null; phone: string | null; is_active: boolean; avatar_path: string | null }
export interface Child {
  id: string; reg_no: string | null; full_name: string; photo_path: string | null; date_of_birth: string; gender: "male" | "female";
  address: string | null; guardian_name: string; guardian_phone: string; guardian_email: string | null;
  emergency_contact_name: string | null; emergency_contact_phone: string | null; registration_date: string;
  sport_category: string | null; training_group_id: string | null; assigned_coach_id: string | null;
  status: "active" | "inactive" | "suspended" | "graduated"; fee_structure_id: string | null; notes: string | null;
}
export interface Group { id: string; name: string; sport_category: string | null; age_min: number | null; age_max: number | null; coach_id: string | null; is_active: boolean; description: string | null }
export interface Coach { id: string; profile_id: string | null; full_name: string; phone: string | null; email: string | null; specialization: string | null; is_active: boolean; joined_on: string | null }
export interface CoachPunch {
  id: string; coach_id: string; work_date: string; punch_in: string; punch_out: string | null; duration_minutes: number | null;
  is_late: boolean; is_early_departure: boolean; notes: string | null; corrected: boolean;
}
export interface MonthlyFee {
  id: string; child_id: string; fee_month: string; amount_due: number; amount_paid: number; due_date: string; status: string;
  effective_status: string; balance: number; child_name: string; reg_no: string | null; waived_reason: string | null;
}
export interface FeePayment { id: string; monthly_fee_id: string; receipt_no: string; amount: number; paid_on: string; payment_method: string; reference: string | null; status: string; note: string | null }

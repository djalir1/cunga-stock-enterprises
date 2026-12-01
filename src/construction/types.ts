export type ProjectHealth = 'on_track' | 'at_risk' | 'over_budget' | 'closed';

export interface ProjectCost {
  project_id: string; division_id: string; number: string; name: string; status: string; budget: number; progress_pct: number;
  start_date: string | null; end_date: string | null; site_location_id: string | null;
  materials: number; labour: number; expenses: number; actual_cost: number; remaining: number; spent_pct: number | null; health: ProjectHealth;
}

export interface Project {
  id: string; number: string; division_id: string; name: string; client_id: string | null; site_location_id: string | null; address: string | null;
  start_date: string | null; end_date: string | null; budget: number; status: string; progress_pct: number; description: string | null;
  client?: { name: string } | null; site?: { name: string } | null;
}

export interface Phase { id: string; project_id: string; name: string; sort_order: number; budget: number; progress_pct: number; start_date: string | null; end_date: string | null }

export interface ProjectUpdate { id: string; project_id: string; phase_id: string | null; progress_pct: number | null; note: string; photo_path: string | null; created_at: string; author?: { full_name: string } | null; phase?: { name: string } | null }

export interface MaterialRequestLine { id: string; product_id: string | null; description: string | null; qty: number; unit: string; est_unit_cost: number; product?: { name: string } | null }
export interface MaterialRequest {
  id: string; number: string; division_id: string; project_id: string; status: string; source: 'hardware' | 'external'; needed_by: string | null; notes: string | null;
  decision_comment: string | null; decided_at: string | null; created_at: string; transfer_id: string | null;
  project?: { name: string } | null; requester?: { full_name: string } | null; material_request_lines?: MaterialRequestLine[];
}

export interface Property {
  id: string; division_id: string; project_id: string | null; parent_id: string | null; name: string; kind: string; address: string | null;
  size_sqm: number | null; bedrooms: number | null; status: string; sale_price: number | null; monthly_rent: number | null; notes: string | null; is_active: boolean;
}

export interface Contract {
  id: string; number: string; division_id: string; property_id: string; customer_id: string; kind: 'sale' | 'rental'; start_date: string; end_date: string | null;
  total_amount: number; deposit: number; installments: number; monthly_rent: number; status: string; document_path: string | null; notes: string | null;
  property?: { name: string } | null; customer?: { name: string; phone: string | null } | null;
}

export interface ScheduleRow { id: string; contract_id: string; division_id: string; customer_id: string; due_date: string; label: string; kind: string; amount: number; paid_amount: number; balance: number }

export interface Worker { id: string; division_id: string; project_id: string | null; name: string; phone: string | null; national_id: string | null; kind: string; trade: string | null; pay_basis: string; rate: number; is_active: boolean }

export interface Attendance { id: string; worker_id: string; project_id: string; work_date: string; status: 'present' | 'half_day' | 'absent'; units: number; rate: number; amount: number; paid: boolean }

export interface Expense { id: string; number: string; division_id: string; project_id: string | null; location_id: string | null; category: string; description: string; amount: number; method: string; paid_to: string | null; expense_date: string; receipt_path: string | null; project?: { name: string } | null }

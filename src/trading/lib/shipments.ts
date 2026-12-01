import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { must } from '@/shared/hooks/useData';

export const SHIPMENT_STEPS = ['ordered', 'shipped', 'at_port', 'clearing', 'in_warehouse'] as const;
export type ShipmentStatus = typeof SHIPMENT_STEPS[number] | 'cancelled';
export const COST_TYPES = ['freight', 'customs', 'clearing', 'inland_transport', 'insurance', 'storage', 'other'] as const;

export interface Shipment {
  id: string; number: string; division_id: string; supplier_id: string | null; origin_country: string; port: string | null; container_no: string | null;
  status: ShipmentStatus; order_date: string; shipped_date: string | null; expected_arrival: string | null; arrived_date: string | null;
  warehouse_id: string | null; currency: string; fx_rate: number; notes: string | null;
  suppliers: { name: string } | null; warehouse: { name: string } | null;
}
export interface Landed {
  shipment_id: string; total_qty: number; goods_value: number; goods_rwf: number; extra_costs: number; landed_total: number;
  landed_per_unit: number | null; by_type: Record<string, number> | null;
}
export interface ShipmentLine { id: string; shipment_id: string; product_id: string; grade: string | null; batch_no: string | null; qty: number; unit_price: number; products: { name: string; base_unit: string; track_grades: boolean } | null }
export interface ShipmentCost { id: string; shipment_id: string; cost_type: typeof COST_TYPES[number]; amount: number; note: string | null; incurred_on: string }

export const SHIPMENT_SELECT = '*, suppliers(name), warehouse:locations!shipments_warehouse_id_fkey(name)';

/** Late = expected arrival has passed and the goods are not yet in the warehouse */
export function daysLate(s: Pick<Shipment, 'status' | 'expected_arrival'>, today: string): number {
  if (!s.expected_arrival || s.status === 'in_warehouse' || s.status === 'cancelled' || s.expected_arrival >= today) return 0;
  return Math.round((new Date(`${today}T00:00:00Z`).getTime() - new Date(`${s.expected_arrival}T00:00:00Z`).getTime()) / 86_400_000);
}

export function nextStatus(s: ShipmentStatus): ShipmentStatus | null {
  const i = SHIPMENT_STEPS.indexOf(s as typeof SHIPMENT_STEPS[number]);
  // Moving into the warehouse is the "Receive" action (it posts stock), never a plain status change
  return i >= 0 && i < SHIPMENT_STEPS.length - 2 ? SHIPMENT_STEPS[i + 1] : null;
}

export function useLanded(ids: string[]) {
  return useQuery({
    queryKey: ['shipments', 'landed', ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async () => {
      const rows = must(await supabase.from('shipment_landed_costs').select('*').in('shipment_id', ids)) as Landed[];
      return new Map(rows.map(r => [r.shipment_id, r]));
    },
  });
}

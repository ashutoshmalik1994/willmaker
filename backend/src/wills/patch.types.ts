/**
 * WillPatch -- the contract between the AI and the database.
 *
 * The AI does NOT return the whole will. It returns a list of typed
 * operations describing only what changed this turn. The backend is
 * the source of truth and applies them. This is the single most
 * important design choice for avoiding the "AI forgot my answer" bug
 * (see DECISIONS.md and INCIDENT.md).
 *
 * Every op is small, explicit, and independently applicable.
 */

export type PatchOp =
  | { op: 'set_testator'; fullName?: string; age?: number; address?: string;
      soundMind?: boolean; hasMinorKids?: boolean }
  | { op: 'set_signature'; date?: string; place?: string }
  | { op: 'add_beneficiary'; tempId: string; name: string; relationship?: string }
  | { op: 'add_asset'; tempId: string; assetType?: string; description: string;
      estValue?: number }
  | { op: 'add_share'; assetRef: string; beneficiaryRef: string; percentage: number }
  | { op: 'set_executor'; name: string; relationship?: string }
  | { op: 'set_guardian'; name: string; relationship?: string }
  | { op: 'add_witness'; name: string; address?: string }
  | { op: 'remove_asset'; description: string }
  | { op: 'remove_beneficiary'; name: string }
  | { op: 'clear_shares'; assetRef: string };

export interface WillPatch {
  ops: PatchOp[];
}

/**
 * What the AI returns each turn. `reply` is shown in chat; `patch`
 * mutates the will; `summaryUpdate` becomes the new rolling memory;
 * `isComplete` is the model's own read on whether it has everything
 * (the backend's validity engine has the final say).
 */
export interface InterviewResult {
  reply: string;
  patch: WillPatch;
  summaryUpdate: string;
  nextTopic: string;
}

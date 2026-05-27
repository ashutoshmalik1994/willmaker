/** The assembled view of a will, as the frontend preview consumes it. */
export interface WillView {
  id: string;
  status: 'draft' | 'completed';
  testator: {
    fullName: string | null;
    age: number | null;
    address: string | null;
    soundMind: boolean;
    hasMinorKids: boolean;
  };
  revocationText: string;
  signature: { date: string | null; place: string | null };
  beneficiaries: Beneficiary[];
  assets: AssetWithShares[];
  executor: Person | null;
  guardian: Person | null;
  witnesses: Witness[];
}

export interface Beneficiary {
  id: string;
  name: string;
  relationship: string | null;
}

export interface AssetWithShares {
  id: string;
  assetType: string;
  description: string;
  estValue: number | null;
  shares: Share[];
}

export interface Share {
  id: string;
  beneficiaryId: string;
  beneficiaryName: string;
  percentage: number;
}

export interface Person {
  name: string;
  relationship: string | null;
}

export interface Witness {
  id: string;
  name: string;
  address: string | null;
}

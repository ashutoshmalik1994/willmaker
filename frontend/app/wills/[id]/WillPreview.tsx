'use client';

/**
 * The live will preview (right half of the builder).
 *
 * It is driven ENTIRELY by real backend data passed in as props --
 * there is no hard-coded sample content. As the interview progresses
 * the parent re-fetches and this re-renders.
 */

interface Share {
  id: string;
  beneficiaryName: string;
  percentage: number;
}
interface Asset {
  id: string;
  assetType: string;
  description: string;
  estValue: number | null;
  shares: Share[];
}
interface Beneficiary {
  id: string;
  name: string;
  relationship: string | null;
}
interface Person {
  name: string;
  relationship: string | null;
}
interface Witness {
  id: string;
  name: string;
  address: string | null;
}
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
  assets: Asset[];
  executor: Person | null;
  guardian: Person | null;
  witnesses: Witness[];
}
export interface ValidityIssue {
  level: 'incomplete' | 'error' | 'warning';
  field: string;
  message: string;
}
export interface ValidityReport {
  issues: ValidityIssue[];
  canComplete: boolean;
  completeness: number;
}

function Empty({ label }: { label: string }) {
  return <span className="empty">{label}</span>;
}

export default function WillPreview({
  will,
  validity,
}: {
  will: WillView;
  validity: ValidityReport;
}) {
  const t = will.testator;
  const errors = validity.issues.filter((i) => i.level === 'error');
  const warnings = validity.issues.filter((i) => i.level === 'warning');
  const incomplete = validity.issues.filter((i) => i.level === 'incomplete');

  return (
    <div className="preview">
      {/* progress */}
      <div style={{ marginBottom: 18 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 13,
            marginBottom: 5,
          }}
        >
          <span>Will completeness</span>
          <strong>{validity.completeness}%</strong>
        </div>
        <div className="progress-track">
          <div
            className="progress-fill"
            style={{ width: `${validity.completeness}%` }}
          />
        </div>
      </div>

      {/* problems & warnings, kept visually distinct */}
      {errors.length > 0 && (
        <div className="doc-section">
          <h3>Problems to fix</h3>
          {errors.map((i, k) => (
            <div key={k} className="issue error">
              {i.message}
            </div>
          ))}
        </div>
      )}
      {warnings.length > 0 && (
        <div className="doc-section">
          <h3>Warnings (will can still be completed)</h3>
          {warnings.map((i, k) => (
            <div key={k} className="issue warning">
              {i.message}
            </div>
          ))}
        </div>
      )}

      {/* ---- the document itself ---- */}
      <div className="doc-section">
        <h3>The Person</h3>
        {t.fullName ? (
          <p>
            {t.fullName}, aged {t.age ?? '—'}, of{' '}
            {t.address || <Empty label="address pending" />}.
            {t.soundMind && ' Of sound mind and memory.'}
          </p>
        ) : (
          <Empty label="Not provided yet" />
        )}
      </div>

      <div className="doc-section">
        <h3>Revocation</h3>
        <p style={{ fontSize: 13 }}>{will.revocationText}</p>
      </div>

      <div className="doc-section">
        <h3>Beneficiaries</h3>
        {will.beneficiaries.length === 0 ? (
          <Empty label="No beneficiaries yet" />
        ) : (
          <ul style={{ paddingLeft: 18, fontSize: 14 }}>
            {will.beneficiaries.map((b) => (
              <li key={b.id}>
                {b.name}
                {b.relationship ? ` — ${b.relationship}` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="doc-section">
        <h3>Assets & Distribution</h3>
        {will.assets.length === 0 ? (
          <Empty label="No assets yet" />
        ) : (
          will.assets.map((a) => {
            const total = a.shares.reduce(
              (s, sh) => s + Number(sh.percentage),
              0,
            );
            return (
              <div key={a.id} className="asset-block">
                <div style={{ fontWeight: 'bold', fontSize: 14 }}>
                  {a.description}
                  {a.estValue != null && (
                    <span style={{ fontWeight: 'normal', color: '#6b6b6b' }}>
                      {' '}
                      (₹{a.estValue.toLocaleString('en-IN')})
                    </span>
                  )}
                </div>
                {a.shares.length === 0 ? (
                  <Empty label="not allocated yet" />
                ) : (
                  <>
                    {a.shares.map((s) => (
                      <div key={s.id} style={{ fontSize: 13 }}>
                        • {s.percentage}% to {s.beneficiaryName}
                      </div>
                    ))}
                    <div
                      style={{
                        fontSize: 12,
                        marginTop: 3,
                        color: Math.abs(total - 100) < 0.01 ? '#2d5a4a' : '#a23b3b',
                      }}
                    >
                      total: {total}%
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="doc-section">
        <h3>Executor</h3>
        {will.executor ? (
          <p>
            {will.executor.name}
            {will.executor.relationship
              ? ` (${will.executor.relationship})`
              : ''}
          </p>
        ) : (
          <Empty label="Not named yet" />
        )}
      </div>

      {(t.hasMinorKids || will.guardian) && (
        <div className="doc-section">
          <h3>Guardian</h3>
          {will.guardian ? (
            <p>
              {will.guardian.name}
              {will.guardian.relationship
                ? ` (${will.guardian.relationship})`
                : ''}
            </p>
          ) : (
            <Empty label="Required — not named yet" />
          )}
        </div>
      )}

      <div className="doc-section">
        <h3>Witnesses</h3>
        {will.witnesses.length === 0 ? (
          <Empty label="No witnesses yet" />
        ) : (
          <ul style={{ paddingLeft: 18, fontSize: 14 }}>
            {will.witnesses.map((w) => (
              <li key={w.id}>
                {w.name}
                {w.address ? `, ${w.address}` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="doc-section">
        <h3>Signature</h3>
        {will.signature.date || will.signature.place ? (
          <p style={{ fontSize: 14 }}>
            Signed at {will.signature.place || <Empty label="place pending" />}{' '}
            on {will.signature.date || <Empty label="date pending" />}.
          </p>
        ) : (
          <Empty label="Signing date and place pending" />
        )}
      </div>

      {incomplete.length > 0 && (
        <div className="doc-section">
          <h3>Still needed</h3>
          {incomplete.map((i, k) => (
            <div key={k} className="issue incomplete">
              {i.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

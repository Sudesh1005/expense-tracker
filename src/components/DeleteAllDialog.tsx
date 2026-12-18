import { useCallback, useEffect, useState } from 'react';
import { getValidToken } from '../auth/google';
import { db } from '../db/localDb';
import { downloadExpensesCsv } from '../lib/backup';
import { errMsg } from '../lib/errors';
import { formatMoney } from '../lib/format';
import { deleteAllData, getSyncStatus, syncNow } from '../sync/syncEngine';

type Step =
  | { kind: 'checking' }
  | { kind: 'blocked'; message: string; needsAuth: boolean }
  | { kind: 'ready'; count: number; incomes: number; total: number }
  | { kind: 'deleting' }
  | { kind: 'done' };

const CONFIRM_WORD = 'DELETE';

export function DeleteAllDialog({ onClose, onReconnect }: { onClose: () => void; onReconnect: () => Promise<void> }) {
  const [step, setStep] = useState<Step>({ kind: 'checking' });
  const [downloaded, setDownloaded] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');

  // Pull the latest data from Drive first, so the download really contains everything.
  const prepare = useCallback(async () => {
    setError('');
    setStep({ kind: 'checking' });
    if (!navigator.onLine)
      return setStep({ kind: 'blocked', needsAuth: false, message: 'You are offline. Connect to the internet to continue.' });
    if (!getValidToken())
      return setStep({ kind: 'blocked', needsAuth: true, message: 'Your Google session has expired. Reconnect to continue.' });
    await syncNow();
    const st = getSyncStatus();
    if (st.state !== 'idle' || st.pending) {
      return setStep({
        kind: 'blocked',
        needsAuth: st.state === 'needs-auth',
        message: st.state === 'needs-auth' ? 'Your Google session has expired. Reconnect to continue.' : `Could not sync with Google Drive. ${st.error ?? ''}`,
      });
    }
    const expenses = (await db.expenses.toArray()).filter((e) => !e.deleted);
    const incomes = (await db.incomes.toArray()).filter((i) => !i.deleted).length;
    setStep({ kind: 'ready', count: expenses.length, incomes, total: expenses.reduce((s, e) => s + e.amount, 0) });
  }, []);

  useEffect(() => {
    void prepare();
  }, [prepare]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && step.kind !== 'deleting' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, step.kind]);

  async function download() {
    try {
      const { fileName } = await downloadExpensesCsv();
      setDownloaded(fileName);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function remove() {
    setError('');
    setStep({ kind: 'deleting' });
    try {
      await deleteAllData();
      setStep({ kind: 'done' });
    } catch (e) {
      setError(errMsg(e));
      void prepare();
    }
  }

  const canDelete = step.kind === 'ready' && downloaded !== null && typed.trim() === CONFIRM_WORD;

  return (
    <div className="backdrop" onClick={() => step.kind !== 'deleting' && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="del-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 id="del-title">{step.kind === 'done' ? 'All data deleted' : 'Delete all data'}</h2>
          {step.kind !== 'deleting' && (
            <button className="icon-btn" aria-label="Close" onClick={onClose}>
              ✕
            </button>
          )}
        </div>

        {step.kind === 'done' ? (
          <>
            <p>✅ Your expenses, categories and budgets were deleted from Google Drive and this device.</p>
            <p className="muted small">Other devices will clear their copy the next time they sync.</p>
            <button className="btn primary" onClick={onClose}>
              OK
            </button>
          </>
        ) : (
          <>
            <p className="alert bad">
              ⚠️ This permanently deletes all your expenses, categories and budgets from Google Drive and from every
              device. It cannot be undone.
            </p>

            {step.kind === 'checking' && <p className="muted">Getting your latest data from Google Drive…</p>}

            {step.kind === 'blocked' && (
              <>
                <p className="error">{step.message}</p>
                <div className="btn-row">
                  {step.needsAuth ? (
                    <button className="btn primary" onClick={() => void onReconnect().then(prepare)}>
                      Reconnect Google
                    </button>
                  ) : (
                    <button className="btn" onClick={() => void prepare()}>
                      Try again
                    </button>
                  )}
                </div>
              </>
            )}

            {(step.kind === 'ready' || step.kind === 'deleting') && (
              <>
                <div className="del-step">
                  <div className="del-step-head">
                    <span className="del-num">1</span> Download your data
                  </div>
                  {step.kind === 'ready' && (
                    <p className="muted small">
                      {step.count} expenses ({formatMoney(step.total)})
                      {step.incomes > 0 && ` and ${step.incomes} income entries`} will be saved as a CSV file. You
                      can bring them back later with Import CSV.
                    </p>
                  )}
                  <button className={'btn' + (downloaded ? '' : ' primary')} onClick={() => void download()} disabled={step.kind === 'deleting'}>
                    ⬇ {downloaded ? 'Download again' : 'Download your data'}
                  </button>
                  {downloaded && (
                    <p className="ok small">
                      ✓ Downloaded <strong>{downloaded}</strong>. Check that it is in your Downloads folder.
                    </p>
                  )}
                </div>

                <div className={'del-step' + (downloaded ? '' : ' locked')}>
                  <div className="del-step-head">
                    <span className="del-num">2</span> Confirm
                  </div>
                  <label className="field">
                    <span className="field-label">
                      Type <strong>{CONFIRM_WORD}</strong> to confirm
                    </span>
                    <input
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      disabled={!downloaded || step.kind === 'deleting'}
                      placeholder={downloaded ? CONFIRM_WORD : 'Download your data first'}
                      autoCapitalize="characters"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                </div>

                <button className="btn danger grow" disabled={!canDelete} onClick={() => void remove()}>
                  {step.kind === 'deleting' ? 'Deleting…' : 'Delete permanently'}
                </button>
              </>
            )}
            {error && <p className="error">{error}</p>}
          </>
        )}
      </div>
    </div>
  );
}

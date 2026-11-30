import React, { useCallback, useState } from 'react';
import type {
  ActiveTab,
  BaselineSession,
  FrParseResult,
  Mb51ParseResult,
  Mb52ParseResult,
  QiRequirementResult,
  ToastMessage,
} from './types/qi';
import { parseFrFile, parseMb51File, parseMb52File } from './lib/parsers';
import { createBaselineSession, loadBaselineSessions } from './lib/storage';
import { RequirementTab } from './components/RequirementTab';
import { TrackingTab } from './components/TrackingTab';
import { AgingTab } from './components/AgingTab';
import { SaveSessionModal } from './components/SaveSessionModal';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('requirements');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Shared SAP workbook states
  const [frData, setFrData] = useState<FrParseResult | null>(null);
  const [selectedWeeks, setSelectedWeeks] = useState<string[]>([]);
  const [mb52Data, setMb52Data] = useState<Mb52ParseResult | null>(null);
  const [mb52Source, setMb52Source] = useState<'tab1' | 'tab3' | null>(null);
  const [mb51Data, setMb51Data] = useState<Mb51ParseResult | null>(null);
  const [loadingMb51, setLoadingMb51] = useState(false);

  // Persisted weekly targets
  const [sessions, setSessions] = useState<BaselineSession[]>(() =>
    loadBaselineSessions()
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');

  // Save Target Modal
  const [pendingSaveResults, setPendingSaveResults] = useState<
    QiRequirementResult[] | null
  >(null);

  const notify = useCallback(
    (text: string, variant: 'success' | 'info' | 'error' = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, text, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const showError = useCallback((msg: string) => {
    setErrorMsg(msg);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearError = useCallback(() => {
    setErrorMsg(null);
  }, []);

  const switchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    clearError();
  };

  const handleUploadFr = async (file: File) => {
    clearError();
    try {
      const parsed = await parseFrFile(file);
      setFrData(parsed);
      setSelectedWeeks([]);
    } catch (err) {
      showError(
        'Could not parse FR file: ' +
          (err instanceof Error ? err.message : String(err))
      );
    }
  };

  const handleUploadMb52 = async (
    file: File,
    source: 'tab1' | 'tab3'
  ) => {
    clearError();
    try {
      const parsed = await parseMb52File(file, {
        requireQiOnly: source === 'tab3',
      });
      setMb52Data(parsed);
      setMb52Source(source);
    } catch (err) {
      showError(
        (source === 'tab3' ? 'Tab 3 MB52 Error: ' : 'Could not parse MB52 file: ') +
          (err instanceof Error ? err.message : String(err))
      );
    }
  };

  const handleUploadMb51 = async (file: File) => {
    clearError();
    setLoadingMb51(true);
    try {
      const parsed = await parseMb51File(file);
      setMb51Data(parsed);
    } catch (err) {
      showError(
        'MB51 Parse Error: ' +
          (err instanceof Error ? err.message : String(err))
      );
    } finally {
      setLoadingMb51(false);
    }
  };

  const handleConfirmSaveTarget = (sessionName: string) => {
    if (!pendingSaveResults || pendingSaveResults.length === 0) return;
    try {
      const saved = createBaselineSession({
        sessionName,
        selectedWeeks,
        items: pendingSaveResults.map((r) => ({
          material: r.material,
          materialType: r.type,
          totalReq: r.totalReq,
          unrestricted: r.unrestricted,
          qiStock: r.qiStock,
          weekReqs: r.weekReqs,
        })),
      });
      setSessions(loadBaselineSessions());
      setSelectedSessionId(saved.id);
      setPendingSaveResults(null);
      notify(
        `✅ Successfully saved ${saved.totalMaterials} materials into Database as [${saved.sessionName}]! This target is now ready for Tab 2 Tracking.`,
        'success'
      );
    } catch (err) {
      showError(
        'Failed to save to Database: ' +
          (err instanceof Error ? err.message : String(err))
      );
    }
  };

  const defaultSessionName = `Week Target (${selectedWeeks.slice(0, 2).join(', ')})`;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#0f172a] p-5 leading-normal">
      <div className="max-w-[1400px] mx-auto">
        {/* Header Banner */}
        <div className="bg-gradient-to-br from-[#1e3a8a] to-[#3b82f6] text-white py-5 px-7 rounded-[14px] mb-5 shadow-[0_10px_15px_-3px_rgba(37,99,235,0.2)] flex justify-between items-center flex-wrap gap-2.5">
          <div>
            <h1 className="text-[22px] font-bold">
              Material Quality Inspection (QI) Management Suite
            </h1>
            <p className="text-[13px] opacity-90">
              Automatic QI Release Generator | Weekly Performance Tracking (MB51
              321+/101+) | Aging Inspection Dashboard
            </p>
          </div>
          <div className="px-2.5 py-[5px] rounded-[20px] text-[11px] font-semibold bg-[#d1fae5] text-[#065f46]">
            💾 Database: Ready (Persistent)
          </div>
        </div>

        {/* Top Navigation Tabs */}
        <div className="flex flex-col sm:flex-row gap-2 mb-5 bg-[#e2e8f0] p-1.5 rounded-xl">
          <button
            type="button"
            onClick={() => switchTab('requirements')}
            className={`flex-1 py-3 px-4 border-0 text-sm font-bold rounded-lg cursor-pointer transition-all flex items-center justify-center gap-2 ${
              activeTab === 'requirements'
                ? 'bg-white text-[#2563eb] shadow-[0_2px_4px_rgba(0,0,0,0.08)]'
                : 'bg-transparent text-[#475569] hover:bg-[#cbd5e1] hover:text-[#1e293b]'
            }`}
          >
            📊 1. QI Requirement Generator
          </button>

          <button
            type="button"
            onClick={() => switchTab('tracking')}
            className={`flex-1 py-3 px-4 border-0 text-sm font-bold rounded-lg cursor-pointer transition-all flex items-center justify-center gap-2 ${
              activeTab === 'tracking'
                ? 'bg-white text-[#2563eb] shadow-[0_2px_4px_rgba(0,0,0,0.08)]'
                : 'bg-transparent text-[#475569] hover:bg-[#cbd5e1] hover:text-[#1e293b]'
            }`}
          >
            📈 2. Weekly Release Tracking
          </button>

          <button
            type="button"
            onClick={() => switchTab('aging')}
            className={`flex-1 py-3 px-4 border-0 text-sm font-bold rounded-lg cursor-pointer transition-all flex items-center justify-center gap-2 ${
              activeTab === 'aging'
                ? 'bg-white text-[#2563eb] shadow-[0_2px_4px_rgba(0,0,0,0.08)]'
                : 'bg-transparent text-[#475569] hover:bg-[#cbd5e1] hover:text-[#1e293b]'
            }`}
          >
            ⏳ 3. Aging / Overdue Dashboard (&gt;7 Days)
          </button>
        </div>

        {/* Error Alert Box */}
        {errorMsg && (
          <div className="bg-[#fef2f2] border border-[#f87171] text-[#991b1b] py-3 px-[18px] rounded-[10px] mb-4 font-semibold text-[13px]">
            ⚠️ Error: {errorMsg}
          </div>
        )}

        {/* Active Tab Content */}
        {activeTab === 'requirements' && (
          <RequirementTab
            frData={frData}
            selectedWeeks={selectedWeeks}
            mb52Data={mb52Data}
            onUploadFr={handleUploadFr}
            onChangeSelectedWeeks={setSelectedWeeks}
            onUploadMb52={(file) => handleUploadMb52(file, 'tab1')}
            onRequestSaveTarget={(results) => setPendingSaveResults(results)}
            onNotify={notify}
          />
        )}

        {activeTab === 'tracking' && (
          <TrackingTab
            sessions={sessions}
            selectedSessionId={selectedSessionId}
            mb51Data={mb51Data}
            loadingMb51={loadingMb51}
            onSelectSessionId={setSelectedSessionId}
            onUploadMb51={handleUploadMb51}
            onError={showError}
            onClearError={clearError}
          />
        )}

        {activeTab === 'aging' && (
          <AgingTab
            mb52Data={mb52Data}
            mb52Source={mb52Source}
            mb51Data={mb51Data}
            onUploadMb52={(file) => handleUploadMb52(file, 'tab3')}
            onUploadMb51={handleUploadMb51}
            onError={showError}
            onClearError={clearError}
          />
        )}
      </div>

      {/* Save Target Modal (iframe-safe replacement for window.prompt) */}
      <SaveSessionModal
        isOpen={Boolean(pendingSaveResults)}
        defaultName={defaultSessionName}
        itemCount={pendingSaveResults?.length ?? 0}
        selectedWeeks={selectedWeeks}
        onClose={() => setPendingSaveResults(null)}
        onSave={handleConfirmSaveTarget}
      />

      {/* Toast Notifications (iframe-safe replacement for window.alert) */}
      {toasts.length > 0 && (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-md">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rounded-lg border px-4 py-3 text-xs font-semibold shadow-lg ${
                toast.variant === 'success'
                  ? 'bg-[#d1fae5] border-[#34d399] text-[#065f46]'
                  : toast.variant === 'error'
                    ? 'bg-[#fee2e2] border-[#f87171] text-[#991b1b]'
                    : 'bg-white border-[#cbd5e1] text-[#0f172a]'
              }`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import type {
  BaselineSession,
  Mb51ParseResult,
  ReleaseStatus,
  WeeklyTrackingResult,
} from '../types/qi';
import { exportTrackingExcel, parseNumber } from '../lib/parsers';

interface TrackingTabProps {
  sessions: BaselineSession[];
  selectedSessionId: string;
  mb51Data: Mb51ParseResult | null;
  loadingMb51: boolean;
  onSelectSessionId: (id: string) => void;
  onUploadMb51: (file: File) => void;
  onError: (msg: string) => void;
  onClearError: () => void;
}

interface Tab2RunResult {
  rows: WeeklyTrackingResult[];
  totalReleaseTarget: number;
  totalReleased321: number;
  totalPending: number;
  overallPct: number;
}

export function TrackingTab({
  sessions,
  selectedSessionId,
  mb51Data,
  loadingMb51,
  onSelectSessionId,
  onUploadMb51,
  onError,
  onClearError,
}: TrackingTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [runResult, setRunResult] = useState<Tab2RunResult | null>(null);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId]
  );

  const handleRunAnalysis = () => {
    onClearError();
    if (!selectedSession || !mb51Data) return;

    if (!selectedSession.items || selectedSession.items.length === 0) {
      onError('No items found for this baseline session.');
      return;
    }

    let totalReleaseTarget = 0;
    let totalReleased321 = 0;
    let totalPending = 0;

    const rows: WeeklyTrackingResult[] = selectedSession.items.map((item) => {
      const totalReq = parseNumber(item.totalReq);
      const prevUnrestricted = parseNumber(item.unrestricted);
      const key = item.material.toUpperCase();

      const releaseTarget = Math.max(0, totalReq - prevUnrestricted);
      const released321 = mb51Data.releases321Map[key] || 0;
      const newGr101Qty = mb51Data.arrivals101Map[key] || 0;
      const pendingBalance = Math.max(0, releaseTarget - released321);
      const progressPct =
        releaseTarget > 0
          ? Math.min(100, Math.round((released321 / releaseTarget) * 100))
          : 100;

      totalReleaseTarget += releaseTarget;
      totalReleased321 += released321;
      totalPending += pendingBalance;

      let status: ReleaseStatus = 'Not Released';
      if (progressPct >= 100) {
        status = 'Completed';
      } else if (released321 > 0) {
        status = 'Partial Release';
      }

      return {
        material: item.material,
        type: item.materialType,
        totalReq,
        prevUnrestricted,
        releaseTarget,
        released321,
        pendingBalance,
        progressPct,
        newGr101Qty,
        status,
      };
    });

    const overallPct =
      totalReleaseTarget > 0
        ? Math.round((totalReleased321 / totalReleaseTarget) * 100)
        : 0;

    setRunResult({
      rows,
      totalReleaseTarget,
      totalReleased321,
      totalPending,
      overallPct,
    });
  };

  const filteredRows = useMemo(() => {
    if (!runResult) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return runResult.rows;
    return runResult.rows.filter(
      (r) =>
        r.material.toLowerCase().includes(q) || r.type.toLowerCase().includes(q)
    );
  }, [runResult, searchQuery]);

  return (
    <div>
      {/* 2-Step Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[18px] mb-5">
        {/* Step 1: Select Baseline Target */}
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-[18px] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05)] flex flex-col">
          <div className="flex items-center mb-3.5">
            <div className="w-[26px] h-[26px] bg-[#dbeafe] text-[#1e40af] rounded-full flex items-center justify-center font-bold text-[13px] mr-2 shrink-0">
              1
            </div>
            <div className="text-[15px] font-bold text-[#1e293b]">
              Select Previous Week Target
            </div>
          </div>

          <label
            htmlFor="dbSessionSelect"
            className="text-xs font-semibold text-[#475569] mt-2 block mb-1"
          >
            Saved Targets in Database:
          </label>
          <select
            id="dbSessionSelect"
            value={selectedSessionId}
            onChange={(e) => onSelectSessionId(e.target.value)}
            className="w-full py-[9px] px-3 border border-[#cbd5e1] rounded-lg bg-white text-[13px] outline-none focus:border-[#2563eb]"
          >
            <option value="">
              {sessions.length > 0
                ? '-- Select Saved Baseline Target --'
                : '-- No Saved Targets Yet --'}
            </option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.sessionName} ({s.createdAt}) - {s.totalMaterials} Items
              </option>
            ))}
          </select>

          <div className="mt-2.5 text-xs text-[#475569]">
            {selectedSession ? (
              <>
                <strong>Selected Target:</strong> {selectedSession.sessionName} |{' '}
                <strong>Created:</strong> {selectedSession.createdAt} |{' '}
                <strong>Materials:</strong> {selectedSession.totalMaterials} items
              </>
            ) : (
              'Select the baseline list sent last week to check pending releases.'
            )}
          </div>
        </div>

        {/* Step 2: Upload MB51 Movements File */}
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-[18px] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05)] flex flex-col">
          <div className="flex items-center mb-3.5">
            <div className="w-[26px] h-[26px] bg-[#dbeafe] text-[#1e40af] rounded-full flex items-center justify-center font-bold text-[13px] mr-2 shrink-0">
              2
            </div>
            <div className="text-[15px] font-bold text-[#1e293b]">
              Upload This Week&apos;s MB51 Movements File
            </div>
          </div>

          <div className="border-2 border-dashed border-[#93c5fd] bg-[#eff6ff] hover:bg-[#dbeafe] hover:border-[#3b82f6] rounded-[10px] p-4 text-center cursor-pointer transition-all relative">
            <div className="text-[28px] mb-1 leading-none">🚚</div>
            <div className="text-[13px] font-semibold text-[#1d4ed8]">
              Select MB51 File (Excel / CSV)
            </div>
            <div className="text-[11px] text-[#64748b]">
              Reads 321 (+) QI Releases &amp; 101 (+) New Plant Arrivals
            </div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadMb51(file);
                e.target.value = '';
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          <div
            className={`mt-2.5 px-2.5 py-[5px] rounded-[20px] text-[11px] font-semibold text-center inline-block ${
              mb51Data && !loadingMb51
                ? 'bg-[#d1fae5] text-[#065f46]'
                : 'bg-[#fef3c7] text-[#92400e]'
            }`}
          >
            {loadingMb51
              ? 'Processing MB51 file...'
              : mb51Data
                ? `MB51 Loaded (${mb51Data.count321} x 321+ Releases | ${mb51Data.count101} x 101+ Arrivals)`
                : 'Waiting for MB51 file...'}
          </div>
        </div>
      </div>

      {/* Primary Action Button */}
      <button
        type="button"
        disabled={!selectedSession || !mb51Data}
        onClick={handleRunAnalysis}
        className="bg-[#2563eb] hover:bg-[#1d4ed8] disabled:bg-[#94a3b8] disabled:cursor-not-allowed disabled:opacity-70 text-white border-0 py-2.5 px-4 rounded-lg font-semibold text-[15px] cursor-pointer transition-colors w-full mb-5 flex items-center justify-center gap-1.5"
      >
        ⚡ Check Released (321 +) &amp; Pending Balance
      </button>

      {/* KPI Cards */}
      {runResult && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
          <div className="bg-white border border-[#cbd5e1] rounded-xl p-4 text-center">
            <div className="text-xs font-semibold text-[#64748b] uppercase">
              Release Target (To Release)
            </div>
            <div className="text-2xl font-extrabold text-[#0f172a] mt-1 tabular-nums">
              {runResult.totalReleaseTarget.toLocaleString()}
            </div>
            <div className="text-[11px] text-[#64748b]">
              (Total Req - Prev. Unrestricted)
            </div>
          </div>

          <div className="bg-white border border-[#cbd5e1] rounded-xl p-4 text-center">
            <div className="text-xs font-semibold text-[#64748b] uppercase">
              Released This Week (321 +)
            </div>
            <div className="text-2xl font-extrabold text-[#059669] mt-1 tabular-nums">
              {runResult.totalReleased321.toLocaleString()}
            </div>
            <div className="text-[11px] text-[#64748b]">
              (Quality Checked &amp; Released)
            </div>
          </div>

          <div className="bg-white border border-[#cbd5e1] rounded-xl p-4 text-center">
            <div className="text-xs font-semibold text-[#64748b] uppercase">
              Release Rate
            </div>
            <div className="text-2xl font-extrabold text-[#2563eb] mt-1 tabular-nums">
              {runResult.overallPct}%
            </div>
          </div>

          <div className="bg-white border border-[#cbd5e1] rounded-xl p-4 text-center">
            <div className="text-xs font-semibold text-[#64748b] uppercase">
              Still Not Released (Pending)
            </div>
            <div className="text-2xl font-extrabold text-[#dc2626] mt-1 tabular-nums">
              {runResult.totalPending.toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2 Results Table */}
      {runResult && (
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-5 mt-4">
          <div className="flex justify-between items-center mb-3.5 flex-wrap gap-2.5">
            <div>
              <h2 className="text-[17px] font-bold text-[#0f172a]">
                Weekly QI Release Reconciliation (MB51 321+ &amp; 101+)
              </h2>
              <p className="text-xs text-[#64748b]">
                Compares last week&apos;s release target against actual 321 (+) QI
                releases and checks 101 (+) new arrivals
              </p>
            </div>
            <div className="flex gap-2.5 items-center flex-wrap">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="🔍 Search material..."
                className="max-w-[250px] py-2 px-3 border border-[#cbd5e1] rounded-md text-[13px] outline-none focus:border-[#2563eb]"
              />
              <button
                type="button"
                disabled={runResult.rows.length === 0}
                onClick={() => exportTrackingExcel(runResult.rows)}
                className="bg-[#059669] hover:bg-[#047857] disabled:bg-[#94a3b8] text-white border-0 py-2.5 px-4 rounded-lg font-semibold text-[13px] cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                📥 Export Report
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse mt-2">
              <thead>
                <tr>
                  {[
                    'Material',
                    'Type',
                    'Total Req (Plan)',
                    'Prev. Unrestricted',
                    'Release Target',
                    'Released (321 +)',
                    'Still Pending',
                    'Progress %',
                    'New Arrivals (101 +)',
                    'Status',
                  ].map((heading) => (
                    <th
                      key={heading}
                      className="bg-[#f1f5f9] py-2.5 px-3 text-left text-[11px] font-bold text-[#475569] uppercase tracking-[0.05em] border-b-2 border-[#cbd5e1] whitespace-nowrap"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="text-center p-5 text-xs text-[#334155] border-b border-[#e2e8f0]"
                    >
                      No results to display.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => {
                    const statusColorClass =
                      r.status === 'Completed'
                        ? 'text-[#059669]'
                        : r.status === 'Partial Release'
                          ? 'text-[#d97706]'
                          : 'text-[#dc2626]';

                    return (
                      <tr
                        key={r.material}
                        className="hover:bg-[#f8fafc] transition-colors"
                      >
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs font-bold font-mono whitespace-pre text-[#334155]">
                          {r.material}
                        </td>
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#334155] whitespace-nowrap">
                          {r.type}
                        </td>
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#334155] whitespace-nowrap tabular-nums">
                          {r.totalReq.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#334155] whitespace-nowrap tabular-nums">
                          {r.prevUnrestricted.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs font-bold text-[#334155] whitespace-nowrap tabular-nums">
                          {r.releaseTarget.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs font-bold text-[#059669] whitespace-nowrap tabular-nums">
                          {r.released321.toLocaleString()}
                        </td>
                        <td
                          className={`py-2.5 px-3 border-b border-[#e2e8f0] text-xs font-bold whitespace-nowrap tabular-nums ${
                            r.pendingBalance > 0
                              ? 'text-[#dc2626]'
                              : 'text-[#64748b]'
                          }`}
                        >
                          {r.pendingBalance.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#334155] whitespace-nowrap tabular-nums">
                          <span className="bg-[#e2e8f0] rounded-md h-3 w-[90px] overflow-hidden inline-block align-middle mr-1.5">
                            <span
                              className="bg-[#059669] h-full block"
                              style={{ width: `${r.progressPct}%` }}
                            />
                          </span>
                          <span>{r.progressPct}%</span>
                        </td>
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#2563eb] font-semibold whitespace-nowrap tabular-nums">
                          {r.newGr101Qty > 0
                            ? `+${r.newGr101Qty.toLocaleString()}`
                            : '-'}
                        </td>
                        <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs whitespace-nowrap">
                          <span className={`font-bold ${statusColorClass}`}>
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

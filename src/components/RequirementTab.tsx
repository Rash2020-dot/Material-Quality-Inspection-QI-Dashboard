import React, { useMemo, useState } from 'react';
import type {
  FrParseResult,
  MaterialTypeLabel,
  Mb52ParseResult,
  QiRequirementResult,
} from '../types/qi';
import { exportRequirementsExcel } from '../lib/parsers';

interface RequirementTabProps {
  frData: FrParseResult | null;
  selectedWeeks: string[];
  mb52Data: Mb52ParseResult | null;
  onUploadFr: (file: File) => void;
  onChangeSelectedWeeks: (weeks: string[]) => void;
  onUploadMb52: (file: File) => void;
  onRequestSaveTarget: (results: QiRequirementResult[]) => void;
  onNotify: (text: string, variant?: 'success' | 'info' | 'error') => void;
}

export function getTypeTagClass(type: MaterialTypeLabel): string {
  if (type === 'Fabric' || type === 'Elastic') {
    return 'bg-[#dbeafe] text-[#1e40af]';
  }
  if (type === 'Lace' || type === 'Lace fabric') {
    return 'bg-[#fce7f3] text-[#9d174d]';
  }
  return 'bg-[#f1f5f9] text-[#475569]';
}

export function RequirementTab({
  frData,
  selectedWeeks,
  mb52Data,
  onUploadFr,
  onChangeSelectedWeeks,
  onUploadMb52,
  onRequestSaveTarget,
  onNotify,
}: RequirementTabProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const sapMaterialsList = useMemo(() => {
    if (!frData || selectedWeeks.length === 0) return [];
    return frData.rows.filter((m) => {
      const totalReq = selectedWeeks.reduce((sum, w) => sum + (m.reqs[w] || 0), 0);
      return totalReq > 0;
    });
  }, [frData, selectedWeeks]);

  const sapCodesText = useMemo(
    () => sapMaterialsList.map((m) => m.material).join('\n'),
    [sapMaterialsList]
  );

  const finalResults = useMemo<QiRequirementResult[]>(() => {
    if (!mb52Data || selectedWeeks.length === 0 || sapMaterialsList.length === 0) {
      return [];
    }

    const list: QiRequirementResult[] = [];
    for (const m of sapMaterialsList) {
      const weekReqs: Record<string, number> = {};
      let totalReq = 0;

      for (const w of selectedWeeks) {
        const r = m.reqs[w] || 0;
        weekReqs[w] = r;
        totalReq += r;
      }

      const key = m.material.toUpperCase();
      const stock = mb52Data.stockMap[key] || { unrestricted: 0, quality: 0 };

      if (stock.unrestricted < totalReq) {
        list.push({
          material: m.material,
          type: m.type,
          qiStock: stock.quality,
          weekReqs,
          totalReq,
          unrestricted: stock.unrestricted,
        });
      }
    }
    return list;
  }, [mb52Data, sapMaterialsList, selectedWeeks]);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return finalResults;
    return finalResults.filter(
      (r) =>
        r.material.toLowerCase().includes(q) || r.type.toLowerCase().includes(q)
    );
  }, [finalResults, searchQuery]);

  const toggleWeek = (week: string) => {
    if (selectedWeeks.includes(week)) {
      onChangeSelectedWeeks(selectedWeeks.filter((w) => w !== week));
    } else {
      onChangeSelectedWeeks([...selectedWeeks, week]);
    }
  };

  const handleCopySap = async () => {
    if (!sapCodesText) return;
    try {
      await navigator.clipboard.writeText(sapCodesText);
      onNotify(
        `✅ ${sapMaterialsList.length} Material Codes copied with exact spacing!`,
        'success'
      );
    } catch {
      onNotify(
        'Could not access clipboard automatically. Please copy from the SAP Material List box.',
        'info'
      );
    }
  };

  const showResults = Boolean(mb52Data && selectedWeeks.length > 0);
  const totalCols = 5 + selectedWeeks.length;

  return (
    <div>
      {/* 3-Step Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-[18px] mb-5">
        {/* Step 1: FR Req */}
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-[18px] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05)] flex flex-col">
          <div className="flex items-center mb-3.5">
            <div className="w-[26px] h-[26px] bg-[#dbeafe] text-[#1e40af] rounded-full flex items-center justify-center font-bold text-[13px] mr-2 shrink-0">
              1
            </div>
            <div className="text-[15px] font-bold text-[#1e293b]">
              Upload FR Req File
            </div>
          </div>

          <div className="border-2 border-dashed border-[#93c5fd] bg-[#eff6ff] hover:bg-[#dbeafe] hover:border-[#3b82f6] rounded-[10px] p-4 text-center cursor-pointer transition-all relative">
            <div className="text-[28px] mb-1 leading-none">📄</div>
            <div className="text-[13px] font-semibold text-[#1d4ed8]">
              Select or Drag FR Req File
            </div>
            <div className="text-[11px] text-[#64748b]">
              Supports .xlsx, .xls, .csv
            </div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadFr(file);
                e.target.value = '';
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          <div
            className={`mt-2.5 px-2.5 py-[5px] rounded-[20px] text-[11px] font-semibold text-center inline-block ${
              frData
                ? 'bg-[#d1fae5] text-[#065f46]'
                : 'bg-[#fef3c7] text-[#92400e]'
            }`}
          >
            {frData
              ? `Loaded ${frData.rows.length} valid materials (${frData.skippedCount} filtered out)`
              : 'Waiting for file...'}
          </div>
        </div>

        {/* Step 2: Select Weeks & SAP Copy */}
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-[18px] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05)] flex flex-col">
          <div className="flex items-center mb-3.5">
            <div className="w-[26px] h-[26px] bg-[#dbeafe] text-[#1e40af] rounded-full flex items-center justify-center font-bold text-[13px] mr-2 shrink-0">
              2
            </div>
            <div className="text-[15px] font-bold text-[#1e293b]">
              Select Weeks &amp; SAP Copy
            </div>
          </div>

          <div className="bg-[#f8fafc] border border-[#cbd5e1] rounded-lg p-2 mt-1">
            <div className="flex justify-between items-center mb-1.5 text-xs">
              <span className="font-semibold text-[#475569]">
                {selectedWeeks.length} week(s) selected
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!frData}
                  onClick={() =>
                    frData && onChangeSelectedWeeks([...frData.dateHeaders])
                  }
                  className="bg-transparent border-0 text-[#2563eb] cursor-pointer text-[11px] font-semibold px-1 py-0.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Select All
                </button>
                <span className="text-[#94a3b8]">|</span>
                <button
                  type="button"
                  disabled={!frData}
                  onClick={() => onChangeSelectedWeeks([])}
                  className="bg-transparent border-0 text-[#2563eb] cursor-pointer text-[11px] font-semibold px-1 py-0.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="max-h-[110px] overflow-y-auto flex flex-wrap gap-1.5">
              {!frData ? (
                <span className="text-[#94a3b8] text-xs p-1.5">
                  Upload FR Req first
                </span>
              ) : (
                frData.dateHeaders.map((week) => {
                  const active = selectedWeeks.includes(week);
                  return (
                    <label
                      key={week}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] cursor-pointer select-none border ${
                        active
                          ? 'border-[#2563eb] bg-[#dbeafe] text-[#1e40af] font-semibold'
                          : 'bg-white border-[#cbd5e1] text-[#334155]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleWeek(week)}
                        className="accent-[#2563eb]"
                      />
                      <span>{week}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {selectedWeeks.length > 0 && (
            <div className="mt-2">
              <label className="text-xs font-semibold text-[#475569] block mb-1">
                📋 SAP Material List ({sapMaterialsList.length} items):
              </label>
              <textarea
                readOnly
                value={sapCodesText}
                className="w-full h-[75px] font-mono text-[11px] bg-[#f8fafc] border border-[#cbd5e1] rounded-md p-1.5 resize-y whitespace-pre outline-none"
              />
            </div>
          )}

          <button
            type="button"
            disabled={sapMaterialsList.length === 0}
            onClick={handleCopySap}
            className="bg-[#2563eb] hover:bg-[#1d4ed8] disabled:bg-[#94a3b8] disabled:cursor-not-allowed disabled:opacity-70 text-white border-0 py-2.5 px-4 rounded-lg font-semibold text-[13px] cursor-pointer transition-colors w-full mt-3 flex items-center justify-center gap-1.5"
          >
            📋 Copy Materials for SAP MB52
          </button>
        </div>

        {/* Step 3: MB52 */}
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-[18px] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05)] flex flex-col">
          <div className="flex items-center mb-3.5">
            <div className="w-[26px] h-[26px] bg-[#dbeafe] text-[#1e40af] rounded-full flex items-center justify-center font-bold text-[13px] mr-2 shrink-0">
              3
            </div>
            <div className="text-[15px] font-bold text-[#1e293b]">
              Upload MB52 Stock File
            </div>
          </div>

          <div
            className={`border-2 border-dashed border-[#93c5fd] bg-[#eff6ff] rounded-[10px] p-4 text-center transition-all relative ${
              selectedWeeks.length === 0
                ? 'opacity-60 cursor-not-allowed'
                : 'cursor-pointer hover:bg-[#dbeafe] hover:border-[#3b82f6]'
            }`}
          >
            <div className="text-[28px] mb-1 leading-none">📊</div>
            <div className="text-[13px] font-semibold text-[#1d4ed8]">
              Select or Drag MB52 File
            </div>
            <div className="text-[11px] text-[#64748b]">
              Supports .xlsx, .xls, .csv
            </div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              disabled={selectedWeeks.length === 0}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadMb52(file);
                e.target.value = '';
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
            />
          </div>

          <div
            className={`mt-2.5 px-2.5 py-[5px] rounded-[20px] text-[11px] font-semibold text-center inline-block ${
              mb52Data
                ? 'bg-[#d1fae5] text-[#065f46]'
                : 'bg-[#fef3c7] text-[#92400e]'
            }`}
          >
            {mb52Data
              ? `MB52 Stock Loaded (${mb52Data.itemCount} items)`
              : selectedWeeks.length > 0
                ? `Ready for MB52 (${sapMaterialsList.length} materials needed)`
                : 'Select weeks first'}
          </div>
        </div>
      </div>

      {/* Tab 1 Results Table */}
      {showResults && (
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-5 mt-4">
          <div className="flex justify-between items-center mb-3.5 flex-wrap gap-2.5">
            <div>
              <h2 className="text-[17px] font-bold text-[#0f172a]">
                QI Required Release List
              </h2>
              <p className="text-xs text-[#64748b]">
                Materials where Unrestricted stock is less than total requirement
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
                disabled={finalResults.length === 0}
                onClick={() => onRequestSaveTarget(finalResults)}
                className="bg-[#d97706] hover:bg-[#b45309] disabled:bg-[#94a3b8] disabled:cursor-not-allowed text-white border-0 py-2.5 px-4 rounded-lg font-semibold text-[13px] cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                💾 Save Target to Database
              </button>
              <button
                type="button"
                disabled={finalResults.length === 0}
                onClick={() =>
                  exportRequirementsExcel(finalResults, selectedWeeks)
                }
                className="bg-[#059669] hover:bg-[#047857] disabled:bg-[#94a3b8] disabled:cursor-not-allowed text-white border-0 py-2.5 px-4 rounded-lg font-semibold text-[13px] cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                📥 Export to Excel
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse mt-2">
              <thead>
                <tr>
                  <th className="bg-[#f1f5f9] py-2.5 px-3 text-left text-[11px] font-bold text-[#475569] uppercase tracking-[0.05em] border-b-2 border-[#cbd5e1] whitespace-nowrap">
                    Material
                  </th>
                  <th className="bg-[#f1f5f9] py-2.5 px-3 text-left text-[11px] font-bold text-[#475569] uppercase tracking-[0.05em] border-b-2 border-[#cbd5e1] whitespace-nowrap">
                    Type
                  </th>
                  <th className="bg-[#f1f5f9] py-2.5 px-3 text-left text-[11px] font-bold text-[#475569] uppercase tracking-[0.05em] border-b-2 border-[#cbd5e1] whitespace-nowrap">
                    Quality Inspection
                  </th>
                  {selectedWeeks.map((w) => (
                    <th
                      key={w}
                      className="bg-[#f1f5f9] py-2.5 px-3 text-left text-[11px] font-bold text-[#475569] uppercase tracking-[0.05em] border-b-2 border-[#cbd5e1] whitespace-nowrap"
                    >
                      Sum of {w}
                    </th>
                  ))}
                  <th className="bg-[#f1f5f9] py-2.5 px-3 text-left text-[11px] font-bold text-[#475569] uppercase tracking-[0.05em] border-b-2 border-[#cbd5e1] whitespace-nowrap">
                    Total Requirement
                  </th>
                  <th className="bg-[#f1f5f9] py-2.5 px-3 text-left text-[11px] font-bold text-[#475569] uppercase tracking-[0.05em] border-b-2 border-[#cbd5e1] whitespace-nowrap">
                    Unrestricted Stock
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredResults.length === 0 ? (
                  <tr>
                    <td
                      colSpan={totalCols}
                      className="text-center p-6 text-[#059669] font-bold text-xs border-b border-[#e2e8f0]"
                    >
                      {finalResults.length === 0
                        ? '🎉 All materials have sufficient Unrestricted stock! No Quality Inspection release required.'
                        : 'No matching materials found.'}
                    </td>
                  </tr>
                ) : (
                  filteredResults.map((r) => (
                    <tr
                      key={r.material}
                      className="hover:bg-[#f8fafc] transition-colors"
                    >
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs font-bold font-mono whitespace-pre text-[#334155]">
                        {r.material}
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs whitespace-nowrap">
                        <span
                          className={`px-1.5 py-[3px] rounded text-[11px] font-semibold ${getTypeTagClass(r.type)}`}
                        >
                          {r.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#d97706] font-bold whitespace-nowrap tabular-nums">
                        {r.qiStock ? r.qiStock.toLocaleString() : '-'}
                      </td>
                      {selectedWeeks.map((w) => {
                        const val = r.weekReqs[w] || 0;
                        return (
                          <td
                            key={w}
                            className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#334155] whitespace-nowrap tabular-nums"
                          >
                            {val > 0 ? val.toLocaleString() : '-'}
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs font-bold text-[#334155] whitespace-nowrap tabular-nums">
                        {r.totalReq.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#334155] whitespace-nowrap tabular-nums">
                        {r.unrestricted.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

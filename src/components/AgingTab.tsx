import React, { useMemo, useState } from 'react';
import type {
  AgingInspectionResult,
  Mb51GrRecord,
  Mb51ParseResult,
  Mb52ParseResult,
} from '../types/qi';
import { classifyMaterial, exportAgingExcel, formatDateStr } from '../lib/parsers';
import { getTypeTagClass } from './RequirementTab';

interface AgingTabProps {
  mb52Data: Mb52ParseResult | null;
  mb52Source: 'tab1' | 'tab3' | null;
  mb51Data: Mb51ParseResult | null;
  onUploadMb52: (file: File) => void;
  onUploadMb51: (file: File) => void;
  onError: (msg: string) => void;
  onClearError: () => void;
}

interface Tab3RunResult {
  rows: AgingInspectionResult[];
  overdueCount: number;
  totalOverdueQty: number;
  criticalCount: number;
  maxDays: number;
}

export function AgingTab({
  mb52Data,
  mb52Source,
  mb51Data,
  onUploadMb52,
  onUploadMb51,
  onError,
  onClearError,
}: AgingTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [runResult, setRunResult] = useState<Tab3RunResult | null>(null);

  const handleRunAgingAnalysis = () => {
    onClearError();

    if (!mb52Data || Object.keys(mb52Data.qiMap).length === 0) {
      onError(
        'Please upload MB52 file with Quality Inspection stock first (in Tab 1 or Tab 3).'
      );
      return;
    }

    if (!mb51Data || mb51Data.gr101List.length === 0) {
      onError(
        'Please upload MB51 Movement file containing positive Movement 101 (+) GRN records.'
      );
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Group 101 (+) GR records by Material and find earliest GR date
    const grMap = new Map<string, Mb51GrRecord>();
    mb51Data.gr101List.forEach((gr) => {
      if (!gr.date) return;
      const key = gr.material.toUpperCase();
      if (!grMap.has(key)) {
        grMap.set(key, { ...gr });
      } else {
        const existing = grMap.get(key)!;
        if (existing.date && gr.date < existing.date) {
          grMap.set(key, { ...gr, qty: existing.qty + gr.qty });
        } else {
          existing.qty += gr.qty;
        }
      }
    });

    const rows: AgingInspectionResult[] = [];
    let overdueCount = 0;
    let totalOverdueQty = 0;
    let criticalCount = 0;
    let maxDays = 0;

    grMap.forEach((gr, key) => {
      const qiStock = mb52Data.qiMap[key] || 0;

      if (qiStock > 0 && gr.date) {
        const grMidnight = new Date(
          gr.date.getFullYear(),
          gr.date.getMonth(),
          gr.date.getDate()
        );
        const diffTime = today.getTime() - grMidnight.getTime();
        const daysInPlant = Math.floor(diffTime / (1000 * 60 * 60 * 24));

        if (daysInPlant > 7) {
          overdueCount++;
          totalOverdueQty += qiStock;
          if (daysInPlant > 14) criticalCount++;
          if (daysInPlant > maxDays) maxDays = daysInPlant;

          const typeLabel = classifyMaterial(gr.material) ?? 'General';

          rows.push({
            material: gr.material,
            type: typeLabel,
            qiStock,
            grDateStr: formatDateStr(gr.date),
            grQty: gr.qty,
            daysInPlant,
            priority: daysInPlant > 14 ? 'High' : 'Medium',
            batchDoc: `${gr.batch} / ${gr.doc}`,
          });
        }
      }
    });

    rows.sort((a, b) => b.daysInPlant - a.daysInPlant);

    setRunResult({
      rows,
      overdueCount,
      totalOverdueQty,
      criticalCount,
      maxDays,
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

  const mb52Ready = Boolean(mb52Data && mb52Data.hasQiColumn);

  return (
    <div>
      {/* 2-Step Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[18px] mb-5">
        {/* Step 1: MB52 */}
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-[18px] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05)] flex flex-col">
          <div className="flex items-center mb-3.5">
            <div className="w-[26px] h-[26px] bg-[#dbeafe] text-[#1e40af] rounded-full flex items-center justify-center font-bold text-[13px] mr-2 shrink-0">
              1
            </div>
            <div className="text-[15px] font-bold text-[#1e293b]">
              MB52 Stock File (Current Quality Inspection)
            </div>
          </div>

          <div className="border-2 border-dashed border-[#93c5fd] bg-[#eff6ff] hover:bg-[#dbeafe] hover:border-[#3b82f6] rounded-[10px] p-4 text-center cursor-pointer transition-all relative">
            <div className="text-[28px] mb-1 leading-none">📦</div>
            <div className="text-[13px] font-semibold text-[#1d4ed8]">
              Select Current MB52 File (or reuse from Tab 1)
            </div>
            <div className="text-[11px] text-[#64748b]">
              Checks materials still remaining in QI stock
            </div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadMb52(file);
                e.target.value = '';
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          <div
            className={`mt-2.5 px-2.5 py-[5px] rounded-[20px] text-[11px] font-semibold text-center inline-block ${
              mb52Ready
                ? 'bg-[#d1fae5] text-[#065f46]'
                : 'bg-[#fef3c7] text-[#92400e]'
            }`}
          >
            {mb52Ready && mb52Data
              ? mb52Source === 'tab1'
                ? `MB52 Ready from Tab 1 (${Object.keys(mb52Data.qiMap).length} items)`
                : `MB52 Loaded (${Object.keys(mb52Data.qiMap).length} items)`
              : 'No MB52 file loaded'}
          </div>
        </div>

        {/* Step 2: MB51 */}
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-[18px] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05)] flex flex-col">
          <div className="flex items-center mb-3.5">
            <div className="w-[26px] h-[26px] bg-[#dbeafe] text-[#1e40af] rounded-full flex items-center justify-center font-bold text-[13px] mr-2 shrink-0">
              2
            </div>
            <div className="text-[15px] font-bold text-[#1e293b]">
              MB51 Movements File (GR Date / 101 +)
            </div>
          </div>

          <div className="border-2 border-dashed border-[#93c5fd] bg-[#eff6ff] hover:bg-[#dbeafe] hover:border-[#3b82f6] rounded-[10px] p-4 text-center cursor-pointer transition-all relative">
            <div className="text-[28px] mb-1 leading-none">📅</div>
            <div className="text-[13px] font-semibold text-[#1d4ed8]">
              Select MB51 File (or reuse from Tab 2)
            </div>
            <div className="text-[11px] text-[#64748b]">
              Reads 101 (+) positive Goods Receipts &amp; GR Dates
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
              mb51Data
                ? 'bg-[#d1fae5] text-[#065f46]'
                : 'bg-[#fef3c7] text-[#92400e]'
            }`}
          >
            {mb51Data
              ? `MB51 Ready (${mb51Data.count101} x 101+ GRN records)`
              : 'No MB51 file loaded'}
          </div>
        </div>
      </div>

      {/* Scan Button */}
      <button
        type="button"
        onClick={handleRunAgingAnalysis}
        className="bg-[#d97706] hover:bg-[#b45309] text-white border-0 py-2.5 px-4 rounded-lg font-semibold text-[15px] cursor-pointer transition-colors w-full mb-5 flex items-center justify-center gap-1.5"
      >
        🔍 Scan for Overdue Inspections (&gt; 7 Days Pending)
      </button>

      {/* KPI Row */}
      {runResult && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
          <div className="bg-white border border-[#cbd5e1] rounded-xl p-4 text-center">
            <div className="text-xs font-semibold text-[#64748b] uppercase">
              Overdue Materials
            </div>
            <div className="text-2xl font-extrabold text-[#dc2626] mt-1 tabular-nums">
              {runResult.overdueCount}
            </div>
          </div>

          <div className="bg-white border border-[#cbd5e1] rounded-xl p-4 text-center">
            <div className="text-xs font-semibold text-[#64748b] uppercase">
              Overdue QI Stock Qty
            </div>
            <div className="text-2xl font-extrabold text-[#d97706] mt-1 tabular-nums">
              {runResult.totalOverdueQty.toLocaleString()}
            </div>
          </div>

          <div className="bg-white border border-[#cbd5e1] rounded-xl p-4 text-center">
            <div className="text-xs font-semibold text-[#64748b] uppercase">
              Critical Delayed (&gt;14 Days)
            </div>
            <div className="text-2xl font-extrabold text-[#dc2626] mt-1 tabular-nums">
              {runResult.criticalCount}
            </div>
          </div>

          <div className="bg-white border border-[#cbd5e1] rounded-xl p-4 text-center">
            <div className="text-xs font-semibold text-[#64748b] uppercase">
              Max Waiting Time
            </div>
            <div className="text-2xl font-extrabold text-[#0f172a] mt-1 tabular-nums">
              {runResult.maxDays} Days
            </div>
          </div>
        </div>
      )}

      {/* Results Table */}
      {runResult && (
        <div className="bg-white border border-[#cbd5e1] rounded-xl p-5 mt-4">
          <div className="flex justify-between items-center mb-3.5 flex-wrap gap-2.5">
            <div>
              <h2 className="text-[17px] font-bold text-[#0f172a]">
                Overdue Quality Inspection Materials (&gt; 7 Days)
              </h2>
              <p className="text-xs text-[#64748b]">
                Materials with Goods Receipt (101 +) older than 7 days that are
                still in Quality Inspection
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
                onClick={() => exportAgingExcel(runResult.rows)}
                className="bg-[#059669] hover:bg-[#047857] disabled:bg-[#94a3b8] text-white border-0 py-2.5 px-4 rounded-lg font-semibold text-[13px] cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                📥 Export Aging List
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
                    'Current QI Stock Qty',
                    'GR Date (101 +)',
                    'GR Qty (101 +)',
                    'Days in Plant',
                    'Priority / Alert',
                    'Batch / Document',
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
                      colSpan={8}
                      className="text-center p-6 text-[#059669] font-bold text-xs border-b border-[#e2e8f0]"
                    >
                      {runResult.rows.length === 0
                        ? '🎉 Great news! No materials are overdue (> 7 days) in Quality Inspection.'
                        : 'No matching materials found.'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => (
                    <tr
                      key={`${r.material}-${r.batchDoc}`}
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
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs font-bold text-[#d97706] whitespace-nowrap tabular-nums">
                        {r.qiStock.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#334155] whitespace-nowrap tabular-nums">
                        {r.grDateStr}
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs text-[#334155] whitespace-nowrap tabular-nums">
                        {r.grQty.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs font-extrabold text-[#dc2626] whitespace-nowrap tabular-nums">
                        {r.daysInPlant} Days
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-xs whitespace-nowrap">
                        <span
                          className={
                            r.priority === 'High'
                              ? 'bg-[#fee2e2] text-[#991b1b] py-[3px] px-2 rounded font-bold'
                              : 'bg-[#fef3c7] text-[#92400e] py-[3px] px-2 rounded font-bold'
                          }
                        >
                          {r.priority} (&gt; {r.priority === 'High' ? '14' : '7'}{' '}
                          Days)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 border-b border-[#e2e8f0] text-[11px] text-[#64748b] whitespace-nowrap">
                        {r.batchDoc}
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

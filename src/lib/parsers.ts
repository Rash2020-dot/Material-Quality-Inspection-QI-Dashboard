import * as XLSX from 'xlsx';
import type {
  AgingInspectionResult,
  FrMaterialRow,
  FrParseResult,
  MaterialTypeLabel,
  Mb51GrRecord,
  Mb51ParseResult,
  Mb52ParseResult,
  Mb52StockEntry,
  QiRequirementResult,
  WeeklyTrackingResult,
} from '../types/qi';

/**
 * Normalizes SAP material codes by trimming leading/trailing whitespace and newlines
 * while strictly preserving exact internal spacing.
 */
export function cleanCode(code: unknown): string {
  if (code === null || code === undefined) return '';
  return String(code).replace(/^[\r\n\s]+|[\r\n\s]+$/g, '');
}

/**
 * SAP minus-aware number parser.
 * Handles -500, 500- (SAP trailing minus), (500), commas, and NBSP characters.
 */
export function parseNumber(val: unknown): number {
  if (val === null || val === undefined) return 0;
  let s = String(val).replace(/,/g, '').replace(/\u00A0/g, '').trim();
  if (!s) return 0;

  let isNegative = false;
  if (s.endsWith('-')) {
    isNegative = true;
    s = s.slice(0, -1).trim();
  } else if (s.startsWith('-')) {
    isNegative = true;
    s = s.slice(1).trim();
  } else if (s.startsWith('(') && s.endsWith(')')) {
    isNegative = true;
    s = s.slice(1, -1).trim();
  }

  const num = parseFloat(s);
  if (Number.isNaN(num)) return 0;
  return isNegative ? -num : num;
}

/**
 * Classifies SAP textile material codes by prefix.
 * Returns null for non-tracked material prefixes.
 */
export function classifyMaterial(code: string): MaterialTypeLabel | null {
  if (!code) return null;
  const c = cleanCode(code).toUpperCase();

  if (
    c.startsWith('TS') ||
    c.startsWith('TF') ||
    c.startsWith('TY') ||
    c.startsWith('TU') ||
    c.startsWith('FO')
  ) {
    return 'Fabric';
  }
  if (c.startsWith('BA') || c.startsWith('BI') || c.startsWith('BZ')) {
    return 'Lace';
  }
  if (c.startsWith('PI')) {
    return 'Lace fabric';
  }
  if (c.startsWith('EL')) {
    return 'Elastic';
  }
  if (c.startsWith('N')) {
    return 'Ribbon/code';
  }
  return null;
}

export function parseAnyDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val;
  }

  const s = String(val).trim();
  if (!s) return null;

  if (/^\d{5}$/.test(s)) {
    const serial = parseInt(s, 10);
    const utcDays = Math.floor(serial - 25569);
    return new Date(utcDays * 86400 * 1000);
  }

  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    return new Date(
      parseInt(dmy[3], 10),
      parseInt(dmy[2], 10) - 1,
      parseInt(dmy[1], 10)
    );
  }

  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const IGNORED_HEADERS = [
  'material',
  'opening',
  'stock',
  'type',
  'unrestricted',
  'quality',
  'inspection',
  'sum',
  'total',
  'plant',
  'storage',
  'uom',
  'status',
  'description',
  'vendor',
  'batch',
];

export function isDateHeader(val: unknown): boolean {
  if (!val) return false;
  const s = String(val).trim();
  const sLower = s.toLowerCase();

  for (const word of IGNORED_HEADERS) {
    if (sLower.includes(word)) return false;
  }

  if (
    /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(s) ||
    /^\d{4}[/.-]\d{1,2}[/.-]\d{1,2}$/.test(s)
  ) {
    return true;
  }

  if (/^\d{5}$/.test(s)) {
    const serial = parseInt(s, 10);
    if (serial >= 35000 && serial <= 60000) return true;
  }

  const parsed = Date.parse(s);
  return !Number.isNaN(parsed) && Number.isNaN(Number(s));
}

export function formatDateStr(val: unknown): string {
  const d = parseAnyDate(val);
  if (!d) return val ? String(val).trim() : '';
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

export async function parseFrFile(file: File): Promise<FrParseResult> {
  const buffer = await file.arrayBuffer();
  const data = new Uint8Array(buffer);
  const workbook = XLSX.read(data, { type: 'array', cellDates: true, dense: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    dateNF: 'm/d/yyyy',
  });

  if (!json || json.length < 2) {
    throw new Error('FR Req file is empty or has no data rows.');
  }

  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(json.length, 15); i++) {
    const row = json[i];
    if (row && row.some((c) => c && String(c).toLowerCase().includes('material'))) {
      headerRowIdx = i;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error("Could not find a 'Material' column in the FR Req file.");
  }

  const rawHeaders = (json[headerRowIdx] || []).map((h) => (h ? String(h).trim() : ''));
  const matIdx = rawHeaders.findIndex((h) => h.toLowerCase().includes('material'));

  const dateHeaders: string[] = [];
  const dateCols: Array<{ idx: number; name: string }> = [];

  rawHeaders.forEach((h, idx) => {
    if (idx > matIdx && isDateHeader(h)) {
      const formattedDate = formatDateStr(h);
      if (!dateHeaders.includes(formattedDate)) {
        dateHeaders.push(formattedDate);
      }
      dateCols.push({ idx, name: formattedDate });
    }
  });

  if (dateHeaders.length === 0) {
    throw new Error('No valid weekly date columns were found in the FR Req header row.');
  }

  const matMap = new Map<string, FrMaterialRow>();
  let skippedCount = 0;

  for (let r = headerRowIdx + 1; r < json.length; r++) {
    const row = json[r];
    if (!row || !row[matIdx]) continue;

    const cleanedMat = cleanCode(row[matIdx]);
    if (!cleanedMat || cleanedMat.toLowerCase() === 'material') continue;

    const materialType = classifyMaterial(cleanedMat);
    if (!materialType) {
      skippedCount++;
      continue;
    }

    const key = cleanedMat.toUpperCase();
    let item = matMap.get(key);
    if (!item) {
      item = {
        material: cleanedMat,
        type: materialType,
        reqs: {},
      };
      matMap.set(key, item);
    }

    for (const col of dateCols) {
      const val = parseNumber(row[col.idx]);
      item.reqs[col.name] = (item.reqs[col.name] || 0) + val;
    }
  }

  return {
    rows: Array.from(matMap.values()),
    dateHeaders,
    skippedCount,
    fileName: file.name,
  };
}

export async function parseMb52File(
  file: File,
  options: { requireQiOnly?: boolean } = {}
): Promise<Mb52ParseResult> {
  const buffer = await file.arrayBuffer();
  const data = new Uint8Array(buffer);
  const workbook = XLSX.read(data, { type: 'array', dense: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false });

  if (!json || json.length < 2) {
    throw new Error('MB52 file is empty.');
  }

  let matIdx = -1;
  let unrestrictIdx = -1;
  let qiIdx = -1;

  for (let i = 0; i < Math.min(json.length, 25); i++) {
    const row = json[i];
    if (!row) continue;
    const cells = row.map((c) => (c ? String(c).toLowerCase().trim() : ''));
    cells.forEach((cell, idx) => {
      if (matIdx === -1 && cell.includes('material')) matIdx = idx;
      if (unrestrictIdx === -1 && cell.includes('unrestrict')) unrestrictIdx = idx;
      if (
        qiIdx === -1 &&
        (cell.includes('quality') || cell.includes('inspection') || cell.includes('insp'))
      ) {
        qiIdx = idx;
      }
    });

    if (options.requireQiOnly) {
      if (matIdx !== -1 && qiIdx !== -1) break;
    } else if (matIdx !== -1 && unrestrictIdx !== -1) {
      break;
    }
  }

  if (options.requireQiOnly) {
    if (matIdx === -1 || qiIdx === -1) {
      throw new Error("MB52 file must contain 'Material' and 'Quality Inspection' columns.");
    }
  } else if (matIdx === -1 || unrestrictIdx === -1) {
    throw new Error("MB52 file must contain 'Material' and 'Unrestricted' columns.");
  }

  const stockMap: Record<string, Mb52StockEntry> = {};
  const qiMap: Record<string, number> = {};

  for (let r = 0; r < json.length; r++) {
    const row = json[r];
    if (!row || !row[matIdx]) continue;
    const code = cleanCode(row[matIdx]);
    if (!code || code.toLowerCase().includes('material')) continue;

    const key = code.toUpperCase();
    const unrestrictVal = unrestrictIdx !== -1 ? parseNumber(row[unrestrictIdx]) : 0;
    const qiVal = qiIdx !== -1 ? parseNumber(row[qiIdx]) : 0;

    if (!stockMap[key]) {
      stockMap[key] = { unrestricted: 0, quality: 0 };
    }
    stockMap[key].unrestricted += unrestrictVal;
    stockMap[key].quality += qiVal;
    qiMap[key] = (qiMap[key] || 0) + qiVal;
  }

  return {
    stockMap,
    qiMap,
    itemCount: Object.keys(stockMap).length,
    hasQiColumn: qiIdx !== -1,
    fileName: file.name,
  };
}

export async function parseMb51File(file: File): Promise<Mb51ParseResult> {
  const buffer = await file.arrayBuffer();
  const data = new Uint8Array(buffer);
  const workbook = XLSX.read(data, { type: 'array', dense: true, cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false });

  if (!json || json.length < 2) {
    throw new Error('MB51 movements file is empty.');
  }

  let matIdx = -1;
  let mvtIdx = -1;
  let dateIdx = -1;
  let qtyIdx = -1;
  let docIdx = -1;
  let batchIdx = -1;

  for (let i = 0; i < Math.min(json.length, 30); i++) {
    const row = json[i];
    if (!row) continue;
    const cells = row.map((c) => (c ? String(c).toLowerCase().trim() : ''));

    cells.forEach((cell, idx) => {
      if (matIdx === -1 && cell.includes('material') && !cell.includes('doc')) matIdx = idx;
      if (
        mvtIdx === -1 &&
        (cell.includes('movement type') || cell === 'mvt' || cell.includes('bwart'))
      ) {
        mvtIdx = idx;
      }
      if (
        dateIdx === -1 &&
        (cell.includes('posting date') ||
          cell.includes('entry date') ||
          cell.includes('doc. date'))
      ) {
        dateIdx = idx;
      }
      if (qtyIdx === -1 && (cell.includes('qty') || cell.includes('quantity'))) qtyIdx = idx;
      if (docIdx === -1 && cell.includes('material doc')) docIdx = idx;
      if (batchIdx === -1 && cell.includes('batch')) batchIdx = idx;
    });

    if (matIdx !== -1 && mvtIdx !== -1 && qtyIdx !== -1) break;
  }

  if (matIdx === -1 || mvtIdx === -1 || qtyIdx === -1) {
    throw new Error(
      "MB51 file must include 'Material', 'Movement Type' (MvT/BWART), and 'Quantity' columns."
    );
  }

  const releases321Map: Record<string, number> = {};
  const arrivals101Map: Record<string, number> = {};
  const gr101List: Mb51GrRecord[] = [];
  let count321 = 0;
  let count101 = 0;

  for (let r = 0; r < json.length; r++) {
    const row = json[r];
    if (!row || !row[matIdx]) continue;

    const code = cleanCode(row[matIdx]);
    if (!code || code.toLowerCase().includes('material')) continue;

    const mvt = row[mvtIdx] ? String(row[mvtIdx]).trim() : '';
    const rawQty = parseNumber(row[qtyIdx]);
    const dateVal = dateIdx !== -1 ? parseAnyDate(row[dateIdx]) : null;
    const key = code.toUpperCase();

    // Movement 321 (+ only): QI to Unrestricted release
    if ((mvt === '321' || mvt.startsWith('321')) && rawQty > 0) {
      releases321Map[key] = (releases321Map[key] || 0) + rawQty;
      count321++;
    }

    // Movement 101 (+ only): New Goods Receipt into plant
    if ((mvt === '101' || mvt.startsWith('101')) && rawQty > 0) {
      arrivals101Map[key] = (arrivals101Map[key] || 0) + rawQty;
      gr101List.push({
        material: code,
        date: dateVal,
        qty: rawQty,
        doc: docIdx !== -1 && row[docIdx] ? String(row[docIdx]) : '-',
        batch: batchIdx !== -1 && row[batchIdx] ? String(row[batchIdx]) : '-',
      });
      count101++;
    }
  }

  return {
    releases321Map,
    arrivals101Map,
    gr101List,
    count321,
    count101,
    fileName: file.name,
  };
}

export function exportRequirementsExcel(
  results: QiRequirementResult[],
  selectedWeeks: string[]
): void {
  if (!results.length) return;
  const exportRows = results.map((r) => {
    const row: Record<string, string | number> = {
      Material: r.material,
      Type: r.type,
      'Quality Inspection': r.qiStock > 0 ? r.qiStock : '-',
    };
    selectedWeeks.forEach((w) => {
      const v = r.weekReqs[w] || 0;
      row[`Sum of ${w}`] = v > 0 ? v : '-';
    });
    row['Total Requirement'] = r.totalReq;
    row['Unrestricted Stock'] = r.unrestricted;
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'QI Target List');
  XLSX.writeFile(wb, `QI_Target_List_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportTrackingExcel(results: WeeklyTrackingResult[]): void {
  if (!results.length) return;
  const exportRows = results.map((r) => ({
    Material: r.material,
    Type: r.type,
    'Total Req (Plan)': r.totalReq,
    'Prev. Unrestricted': r.prevUnrestricted,
    'Release Target': r.releaseTarget,
    'Released (321 +)': r.released321,
    'Still Pending': r.pendingBalance,
    'Release Rate %': `${r.progressPct}%`,
    'New Arrivals (101 +)': r.newGr101Qty,
    Status: r.status,
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Release Tracking');
  XLSX.writeFile(
    wb,
    `Weekly_Release_Tracking_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function exportAgingExcel(results: AgingInspectionResult[]): void {
  if (!results.length) return;
  const exportRows = results.map((r) => ({
    Material: r.material,
    Type: r.type,
    'Current QI Stock Qty': r.qiStock,
    'GR Date (101 +)': r.grDateStr,
    'GR Qty (101 +)': r.grQty,
    'Days in Plant': r.daysInPlant,
    Priority: r.priority,
    'Batch / Document': r.batchDoc,
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Overdue QI List');
  XLSX.writeFile(wb, `Overdue_QI_List_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function downloadSapTemplate(kind: 'fr' | 'mb52' | 'mb51'): void {
  const wb = XLSX.utils.book_new();
  const today = new Date();
  const fmt = (offsetDays: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offsetDays);
    return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
  };

  if (kind === 'fr') {
    const rows = [
      { Material: 'TS 104502 BLK', [fmt(7)]: 1200, [fmt(14)]: 800, [fmt(21)]: 450 },
      { Material: 'BA 208810 WHT', [fmt(7)]: 650, [fmt(14)]: 350, [fmt(21)]: 0 },
      { Material: 'EL 309100 NUD', [fmt(7)]: 900, [fmt(14)]: 0, [fmt(21)]: 500 },
      { Material: 'PI 440120 NVY', [fmt(7)]: 400, [fmt(14)]: 300, [fmt(21)]: 250 },
      { Material: 'N 901220 RED', [fmt(7)]: 320, [fmt(14)]: 180, [fmt(21)]: 100 },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'FR_Req');
    XLSX.writeFile(wb, 'Template_FR_Req.xlsx');
    return;
  }

  if (kind === 'mb52') {
    const rows = [
      { Material: 'TS 104502 BLK', Plant: '1000', Unrestricted: 500, 'Quality Inspection': 1600 },
      { Material: 'BA 208810 WHT', Plant: '1000', Unrestricted: 200, 'Quality Inspection': 900 },
      { Material: 'EL 309100 NUD', Plant: '1000', Unrestricted: 1450, 'Quality Inspection': 0 },
      { Material: 'PI 440120 NVY', Plant: '1000', Unrestricted: 100, 'Quality Inspection': 750 },
      { Material: 'N 901220 RED', Plant: '1000', Unrestricted: 0, 'Quality Inspection': 600 },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'MB52');
    XLSX.writeFile(wb, 'Template_MB52_Stock.xlsx');
    return;
  }

  const rows = [
    {
      Material: 'TS 104502 BLK',
      'Movement Type': '321',
      'Posting Date': fmt(-2),
      Quantity: 1100,
      'Material Document': '4900182101',
      Batch: 'B2611A',
    },
    {
      Material: 'TS 104502 BLK',
      'Movement Type': '101',
      'Posting Date': fmt(-16),
      Quantity: 1800,
      'Material Document': '5000109220',
      Batch: 'B2611A',
    },
    {
      Material: 'BA 208810 WHT',
      'Movement Type': '321',
      'Posting Date': fmt(-1),
      Quantity: 800,
      'Material Document': '4900182144',
      Batch: 'B2611C',
    },
    {
      Material: 'PI 440120 NVY',
      'Movement Type': '101',
      'Posting Date': fmt(-11),
      Quantity: 750,
      'Material Document': '5000110402',
      Batch: 'B2611F',
    },
    {
      Material: 'N 901220 RED',
      'Movement Type': '101',
      'Posting Date': fmt(-19),
      Quantity: 600,
      'Material Document': '5000108891',
      Batch: 'B2610Z',
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'MB51');
  XLSX.writeFile(wb, 'Template_MB51_Movements.xlsx');
}

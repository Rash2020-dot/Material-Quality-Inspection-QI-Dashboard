export type MaterialTypeLabel =
  | 'Fabric'
  | 'Lace'
  | 'Lace fabric'
  | 'Elastic'
  | 'Ribbon/code'
  | 'General';

export type ActiveTab = 'requirements' | 'tracking' | 'aging';

export interface FrMaterialRow {
  material: string;
  type: MaterialTypeLabel;
  reqs: Record<string, number>;
}

export interface FrParseResult {
  rows: FrMaterialRow[];
  dateHeaders: string[];
  skippedCount: number;
  fileName: string;
}

export interface Mb52StockEntry {
  unrestricted: number;
  quality: number;
}

export interface Mb52ParseResult {
  stockMap: Record<string, Mb52StockEntry>;
  qiMap: Record<string, number>;
  itemCount: number;
  hasQiColumn: boolean;
  fileName: string;
}

export interface Mb51GrRecord {
  material: string;
  date: Date | null;
  qty: number;
  doc: string;
  batch: string;
}

export interface Mb51ParseResult {
  releases321Map: Record<string, number>;
  arrivals101Map: Record<string, number>;
  gr101List: Mb51GrRecord[];
  count321: number;
  count101: number;
  fileName: string;
}

export interface QiRequirementResult {
  material: string;
  type: MaterialTypeLabel;
  qiStock: number;
  weekReqs: Record<string, number>;
  totalReq: number;
  unrestricted: number;
}

export interface BaselineItem {
  material: string;
  materialType: MaterialTypeLabel;
  totalReq: number;
  unrestricted: number;
  qiStock: number;
  weekReqs: Record<string, number>;
}

export interface BaselineSession {
  id: string;
  sessionName: string;
  createdAt: string;
  selectedWeeks: string[];
  totalMaterials: number;
  items: BaselineItem[];
}

export type ReleaseStatus = 'Completed' | 'Partial Release' | 'Not Released';

export interface WeeklyTrackingResult {
  material: string;
  type: MaterialTypeLabel;
  totalReq: number;
  prevUnrestricted: number;
  releaseTarget: number;
  released321: number;
  pendingBalance: number;
  progressPct: number;
  newGr101Qty: number;
  status: ReleaseStatus;
}

export type AgingPriority = 'High' | 'Medium';

export interface AgingInspectionResult {
  material: string;
  type: MaterialTypeLabel;
  qiStock: number;
  grDateStr: string;
  grQty: number;
  daysInPlant: number;
  priority: AgingPriority;
  batchDoc: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  variant: 'success' | 'info' | 'error';
}

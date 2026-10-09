//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'wouter';
import { getStationSession, getStaffSession, clearStaffSession, StaffSession } from '@/lib/session';
import { PinPad } from '@/components/PinPad';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, WifiOff, History, ChevronDown, ChevronUp, Loader2, Save, Pencil, X, Check } from 'lucide-react';
import { Input } from '@/components/ui/input';

// ── Constants ─────────────────────────────────────────────────────────────────

const SHIFTS = [
  { id: '06:00-13:00' as const, label: '6AM – 1PM' },
  { id: '13:00-17:30' as const, label: '1PM – 5:30PM' },
  { id: '17:30-06:00' as const, label: '5:30PM – 6AM' },
];
type ShiftId = '06:00-13:00' | '13:00-17:30' | '17:30-06:00';

const FUEL_TYPES = [
  { id: 'unleaded' as const, label: 'Unleaded', color: '#22c55e' },
  { id: 'diesel' as const, label: 'Diesel', color: '#eab308' },
  { id: 'premium' as const, label: 'Premium', color: '#ef4444' },
];
type FuelTypeId = 'unleaded' | 'diesel' | 'premium';

const OFFLINE_KEY = 'fuelLevelOfflineQueue';

// ── Offline helpers ───────────────────────────────────────────────────────────

interface OfflineItem {
  id: string;
  stationId: number;
  staffId: number;
  shift: ShiftId;
  shiftDate: string;
  entries: {
    fuelType: FuelTypeId;
    beginningLevel: number;
    dischargeLevel: number;
    sales: number;
    calculatedEnding: number;
    actualEnding: number;
    variance: number;
  }[];
  savedAt: string;
}

function getQueue(): OfflineItem[] {
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch { return []; }
}
function setQueue(q: OfflineItem[]) { localStorage.setItem(OFFLINE_KEY, JSON.stringify(q)); }
function enqueue(item: OfflineItem) {
  // Replace any existing entry for same station+shift+date
  const q = getQueue().filter(i => !(i.stationId === item.stationId && i.shift === item.shift && i.shiftDate === item.shiftDate));
  setQueue([...q, item]);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function calcEnd(begin: string, discharge: string, sales: string): number | null {
  const b = parseFloat(begin), d = parseFloat(discharge || '0'), s = parseFloat(sales);
  if (isNaN(b) || isNaN(s)) return null;
  return Math.max(0, b + d - s);
}

function calcVariance(calcEnding: number | null, actualEnding: string): number | null {
  if (calcEnding === null) return null;
  const a = parseFloat(actualEnding);
  if (isNaN(a)) return null;
  return a - calcEnding;
}

// ── Component ─────────────────────────────────────────────────────────────────

interface FuelEntry { beginningLevel: string; dischargeLevel: string; sales: string; actualEnding: string; }

type Entries = Record<FuelTypeId, FuelEntry>;

const defaultEntries = (): Entries => ({
  unleaded: { beginningLevel: '', dischargeLevel: '', sales: '', actualEnding: '' },
  diesel:   { beginningLevel: '', dischargeLevel: '', sales: '', actualEnding: '' },
  premium:  { beginningLevel: '', dischargeLevel: '', sales: '', actualEnding: '' },
});

export default function FuelLevel() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const station = getStationSession();

  // Always require PIN on every visit — clear any cached staff session on mount
  const [showPin, setShowPin] = useState(true);
  const [activeStaff, setActiveStaff] = useState<StaffSession | null>(null);
  // Ref tracks successful PIN so onOpenChange closure always sees the current value,
  // even inside React's batched update cycle where state reads are stale.
  const pinSucceeded = useRef(false);

  // Clear staff session immediately so returning to this page always requires PIN
  useEffect(() => {
    clearStaffSession();
  }, []);

  const [shift, setShift] = useState<ShiftId>('06:00-13:00');
  const [shiftDate, setShiftDate] = useState(todayStr());
  const [entries, setEntries] = useState<Entries>(defaultEntries());
  const [beginningEditable, setBeginningEditable] = useState<Record<FuelTypeId, boolean>>({
    unleaded: true,
    diesel: true,
    premium: true,
  });
  const [autoFillLoading, setAutoFillLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingSync, setPendingSync] = useState(getQueue().length > 0);
  const [history, setHistory] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  // ── History inline-edit state ─────────────────────────────────────────────
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Record<FuelTypeId, FuelEntry> | null>(null);
  const [editShift, setEditShift] = useState<ShiftId | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  // Online/offline tracking
  useEffect(() => {
    const up = () => { setIsOnline(true); };
    const dn = () => setIsOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', dn);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', dn); };
  }, []);

  // Sync offline queue when online
  const syncQueue = useCallback(async () => {
    const q = getQueue();
    if (!q.length) return;
    const remaining: OfflineItem[] = [];
    let synced = 0;
    for (const item of q) {
      try {
        const r = await fetch('/api/fuel-levels/batch', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        if (r.ok) { synced++; } else { remaining.push(item); }
      } catch { remaining.push(item); }
    }
    setQueue(remaining);
    setPendingSync(remaining.length > 0);
    if (synced > 0) toast({ title: `${synced} offline shift${synced > 1 ? 's' : ''} synced`, description: 'Data uploaded successfully.' });
  }, [toast]);

  useEffect(() => { if (isOnline && pendingSync) syncQueue(); }, [isOnline, pendingSync, syncQueue]);

  // Auto-fill beginning levels from previous shift's ending (all three fuel types).
  // Only fills a fuel type if the previous shift has a saved actualEnding for it;
  // if null/missing, the beginning field stays empty for manual entry.
  const loadPreviousEnding = useCallback(async (s: ShiftId, date: string) => {
    if (!station?.stationId) return;
    setAutoFillLoading(true);
    try {
      const r = await fetch(`/api/fuel-levels/station/${station.stationId}/previous-ending?shift=${encodeURIComponent(s)}&shiftDate=${date}`);
      if (r.ok) {
        const data: Record<FuelTypeId, number | null> = await r.json();
        const FUEL_IDS: FuelTypeId[] = ['unleaded', 'diesel', 'premium'];

        // Update beginning levels — separate from setBeginningEditable to avoid
        // side-effect inside a React state updater function.
        setEntries(prev => {
          const next = { ...prev };
          for (const ft of FUEL_IDS) {
            if (data[ft] !== null && data[ft] !== undefined) {
              next[ft] = { ...next[ft], beginningLevel: String(data[ft]) };
            }
          }
          return next;
        });

        // Lock the beginning field (show Edit button) for any type that was filled.
        setBeginningEditable(prev => {
          const next = { ...prev };
          for (const ft of FUEL_IDS) {
            if (data[ft] !== null && data[ft] !== undefined) next[ft] = false;
          }
          return next;
        });
      }
    } catch { /* ignore */ }
    setAutoFillLoading(false);
  }, [station?.stationId]);

  useEffect(() => {
    if (!showPin) {
      // Clear the form so stale numbers from a previous shift/date never carry over
      setEntries(defaultEntries());
      setBeginningEditable({ unleaded: true, diesel: true, premium: true });
      loadPreviousEnding(shift, shiftDate);
    }
  }, [shift, shiftDate, showPin, loadPreviousEnding]);

  // Update a field for a fuel type; auto-update actualEnding when begin/discharge/sales change,
  // but ONLY while actualEnding is still empty — never overwrite a value the user has typed.
  const updateEntry = (ft: FuelTypeId, field: keyof FuelEntry, value: string) => {
    setEntries(prev => {
      const entry = { ...prev[ft], [field]: value };
      if (field === 'beginningLevel' || field === 'dischargeLevel' || field === 'sales') {
        const c = calcEnd(
          field === 'beginningLevel' ? value : entry.beginningLevel,
          field === 'dischargeLevel' ? value : entry.dischargeLevel,
          field === 'sales' ? value : entry.sales
        );
        if (c !== null && entry.actualEnding === '') entry.actualEnding = c.toFixed(2);
      }
      return { ...prev, [ft]: entry };
    });
  };

  const handleSave = async () => {
    const staff = activeStaff;
    if (!station || !staff) { setShowPin(true); return; }

    // Validate all fields filled
    for (const ft of FUEL_TYPES) {
      const e = entries[ft.id];
        if (!e.beginningLevel || !e.sales || !e.actualEnding) {
        toast({ title: 'Incomplete', description: `Fill all fields for ${ft.label}.`, variant: 'destructive' });
        return;
      }
    }

    const payload: OfflineItem = {
      id: `${station.stationId}-${shift}-${shiftDate}-${Date.now()}`,
      stationId: station.stationId,
      staffId: staff.staffId,
      shift,
      shiftDate,
      entries: FUEL_TYPES.map(ft => {
        const e = entries[ft.id];
        const beginningLevel = parseFloat(e.beginningLevel);
        const dischargeLevel = parseFloat(e.dischargeLevel || '0');
        const sales = parseFloat(e.sales);
        const calculatedEnding = Math.max(0, beginningLevel + dischargeLevel - sales);
        const actualEnding = parseFloat(e.actualEnding);
        const variance = actualEnding - calculatedEnding;
        return { fuelType: ft.id, beginningLevel, dischargeLevel, sales, calculatedEnding, actualEnding, variance };
      }),
      savedAt: new Date().toISOString(),
    };

    if (!navigator.onLine) {
      enqueue(payload);
      setPendingSync(true);
      toast({ title: 'Saved offline ✓', description: 'Will sync automatically when online.' });
      return;
    }

    setSaving(true);
    try {
      const r = await fetch('/api/fuel-levels/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (r.ok) {
        toast({ title: 'Shift saved ✓', description: `${SHIFTS.find(s => s.id === shift)?.label} logged.` });
        // Reset sales only; keep beginning levels (ending becomes next beginning)
        setEntries(prev => {
          const next = { ...prev };
          (Object.keys(next) as FuelTypeId[]).forEach(ft => {
            next[ft] = { beginningLevel: next[ft].actualEnding, dischargeLevel: '', sales: '', actualEnding: '' };
          });
          setBeginningEditable({ unleaded: false, diesel: false, premium: false });
          return next;
        });
        if (showHistory) loadHistory();
      } else {
        throw new Error('Server error');
      }
    } catch {
      enqueue(payload);
      setPendingSync(true);
      toast({ title: 'Saved offline ✓', description: 'Connection issue — will sync when restored.' });
    }
    setSaving(false);
  };

  const loadHistory = async () => {
    if (!station?.stationId) return;
    setHistoryLoading(true);
    try {
      const r = await fetch(`/api/fuel-levels/station/${station.stationId}/history`);
      if (r.ok) setHistory(await r.json());
    } catch { /* ignore */ }
    setHistoryLoading(false);
    setShowHistory(true);
  };

  // Open inline edit for a history shift group
  const startEdit = (items: any[]) => {
    const draft: Record<FuelTypeId, FuelEntry> = {
      unleaded: { beginningLevel: '', dischargeLevel: '', sales: '', actualEnding: '' },
      diesel:   { beginningLevel: '', dischargeLevel: '', sales: '', actualEnding: '' },
      premium:  { beginningLevel: '', dischargeLevel: '', sales: '', actualEnding: '' },
    };
    for (const item of items) {
      const ft = item.fuelType as FuelTypeId;
      if (ft in draft) {
        draft[ft] = {
          beginningLevel: String(item.beginningLevel ?? ''),
          dischargeLevel: String(item.dischargeLevel ?? '0'),
          sales:          String(item.sales ?? ''),
          actualEnding:   String(item.actualEnding ?? ''),
        };
      }
    }
    setEditDraft(draft);
    setEditShift(items[0]?.shift as ShiftId ?? '06:00-13:00');
  };

  const updateEditDraft = (ft: FuelTypeId, field: keyof FuelEntry, value: string) => {
    setEditDraft(prev => {
      if (!prev) return prev;
      const entry = { ...prev[ft], [field]: value };
      // Auto-compute actualEnding from formula when begin/discharge/sales change
      if (field !== 'actualEnding') {
        const c = calcEnd(
          field === 'beginningLevel' ? value : entry.beginningLevel,
          field === 'dischargeLevel' ? value : entry.dischargeLevel,
          field === 'sales' ? value : entry.sales,
        );
        if (c !== null && entry.actualEnding === '') entry.actualEnding = c.toFixed(2);
      }
      return { ...prev, [ft]: entry };
    });
  };

  const saveHistoryEdit = async (items: any[]) => {
    if (!editDraft || !station?.stationId || !editShift) return;
    const first = items[0];
    // Validate all 3 fuel types
    for (const ft of FUEL_TYPES) {
      const e = editDraft[ft.id];
      if (!e.beginningLevel || !e.sales || !e.actualEnding) {
        toast({ title: 'Incomplete', description: `Fill all fields for ${ft.label}.`, variant: 'destructive' });
        return;
      }
    }
    setEditSaving(true);
    try {
      const payload: any = {
        stationId: station.stationId,
        staffId: first.staffId,
        shift: editShift,                // new shift (may differ from original)
        shiftDate: first.shiftDate,
        entries: FUEL_TYPES.map(ft => {
          const e = editDraft[ft.id];
          const b = parseFloat(e.beginningLevel);
          const d = parseFloat(e.dischargeLevel || '0');
          const s = parseFloat(e.sales);
          const calcEnding = Math.max(0, b + d - s);
          const actual = parseFloat(e.actualEnding);
          return { fuelType: ft.id, beginningLevel: b, dischargeLevel: d, sales: s,
                   calculatedEnding: calcEnding, actualEnding: actual, variance: actual - calcEnding };
        }),
      };
      // Tell the API to delete the old slot when shift label changed
      if (editShift !== first.shift) payload.oldShift = first.shift;
      const r = await fetch('/api/fuel-levels/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (r.ok) {
        toast({ title: 'Shift updated ✓' });
        setEditingKey(null);
        setEditDraft(null);
        // Refresh history
        const h = await fetch(`/api/fuel-levels/station/${station.stationId}/history`);
        if (h.ok) setHistory(await h.json());
      } else {
        toast({ title: 'Save failed', description: 'Server error. Try again.', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Save failed', description: 'Network error. Try again.', variant: 'destructive' });
    }
    setEditSaving(false);
  };

  return (
    <div className="min-h-[100dvh] flex flex-col p-4">
      {/* Header */}
      <div className="flex items-center mb-6 mt-4">
        <Button variant="ghost" onClick={() => { clearStaffSession(); setLocation('/dashboard'); }}
          className="mr-4 w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset">
          <ArrowLeft className="w-6 h-6" />
        </Button>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-foreground">Fuel Level Log</h1>
          <p className="text-xs text-muted-foreground font-medium">{station?.stationName}</p>
        </div>
      </div>

      {activeStaff ? (
        <>
          {/* Staff greeting */}
          <div className="mb-4 flex items-center gap-3 px-4 py-3 rounded-2xl bg-primary/10 border border-primary/20">
            <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-white text-base font-black shrink-0">
              {activeStaff.staffName.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-base font-black text-primary truncate">
                Hi, {activeStaff.staffName.split(' ')[0]}!
              </p>
              <p className="text-[10px] text-primary/60 font-medium">Ready to log your shift</p>
            </div>
            <button
              onClick={() => { clearStaffSession(); setActiveStaff(null); setShowPin(true); }}
              className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider hover:text-primary px-2 py-1 rounded-lg"
            >
              Switch
            </button>
          </div>

          {/* Date */}
          <div className="mb-4">
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 block">Shift Date</label>
            <input type="date" value={shiftDate} onChange={e => setShiftDate(e.target.value)}
              className="w-full h-12 px-4 rounded-2xl neumorphic-inset border-none bg-background text-foreground font-semibold text-sm" />
          </div>

          {/* Shift picker */}
          <div className="mb-6">
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 block">Select Shift</label>
            <div className="grid grid-cols-3 gap-2">
              {SHIFTS.map(s => (
                <button key={s.id} onClick={() => setShift(s.id)}
                  className={`h-14 rounded-2xl text-xs font-bold transition-all leading-tight px-1 ${shift === s.id ? 'bg-primary text-primary-foreground primary-glow' : 'neumorphic text-muted-foreground'}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {autoFillLoading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
              <Loader2 className="w-4 h-4 animate-spin" />
              Auto-filling from previous shift…
            </div>
          )}

          {/* Fuel entries */}
          <div className="space-y-4 mb-6">
            {FUEL_TYPES.map(ft => {
              const e = entries[ft.id];
              const ce = calcEnd(e.beginningLevel, e.dischargeLevel, e.sales);
              const v = calcVariance(ce, e.actualEnding);
              return (
                <div key={ft.id} className="neumorphic p-4 rounded-3xl">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: ft.color }} />
                    <h3 className="font-bold text-base text-foreground">{ft.label}</h3>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {/* Beginning */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">Beginning (L)</label>
                        <button type="button" onClick={() => setBeginningEditable(prev => ({ ...prev, [ft.id]: true }))}
                          className="fuel-level-edit-control inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-primary"
                          aria-label={`Edit ${ft.label} beginning level`} title={`Edit ${ft.label} beginning level`}>
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                      </div>
                      <input type="number" inputMode="decimal" value={e.beginningLevel}
                        onChange={ev => updateEntry(ft.id, 'beginningLevel', ev.target.value)}
                        readOnly={!beginningEditable[ft.id]}
                        className={`w-full h-12 px-3 rounded-xl neumorphic-inset border-none bg-background text-foreground font-bold text-lg focus:outline-none focus:ring-2 focus:ring-primary/40 ${!beginningEditable[ft.id] ? 'opacity-70' : ''}`}
                        placeholder="0.00" min="0" step="0.01" />

                      <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mt-3 mb-1 block">Discharge (L)</label>
                      <input type="number" inputMode="decimal" value={e.dischargeLevel}
                        onChange={ev => updateEntry(ft.id, 'dischargeLevel', ev.target.value)}
                        className="w-full h-12 px-3 rounded-xl neumorphic-inset border-none bg-background text-foreground font-bold text-lg focus:outline-none focus:ring-2 focus:ring-primary/40"
                        placeholder="0.00" min="0" step="0.01" />
                    </div>

                    {/* Sales */}
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1 block">Sales (L)</label>
                      <input type="number" inputMode="decimal" value={e.sales}
                        onChange={ev => updateEntry(ft.id, 'sales', ev.target.value)}
                        className="w-full h-12 px-3 rounded-xl neumorphic-inset border-none bg-background text-foreground font-bold text-lg focus:outline-none focus:ring-2 focus:ring-primary/40"
                        placeholder="0.00" min="0" step="0.01" />
                    </div>

                    {/* Calculated ending (read-only) */}
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1 block">Calc. Ending (L)</label>
                      <div className="h-12 px-3 rounded-xl neumorphic flex items-center text-lg font-bold text-muted-foreground select-none">
                        {ce !== null ? ce.toFixed(2) : '—'}
                      </div>
                    </div>

                    {/* Actual ending (editable) */}
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1 block">Actual Ending (L)</label>
                      <input type="number" inputMode="decimal" value={e.actualEnding}
                        onChange={ev => updateEntry(ft.id, 'actualEnding', ev.target.value)}
                        className="w-full h-12 px-3 rounded-xl neumorphic-inset border-none bg-background text-foreground font-bold text-lg focus:outline-none focus:ring-2 focus:ring-primary/40"
                        placeholder="0.00" min="0" step="0.01" />
                    </div>
                  </div>

                  {/* Variance badge */}
                  {v !== null && (
                    <div className={`mt-3 px-4 py-2 rounded-xl flex items-center justify-between ${
                      Math.abs(v) <= 0.01 ? 'bg-green-50 text-green-700'
                      : v > 0 ? 'bg-blue-50 text-blue-700'
                      : 'bg-red-50 text-red-700'}`}>
                      <span className="text-xs font-bold uppercase tracking-wider">
                        {Math.abs(v) <= 0.01 ? '✓ Balanced' : v > 0 ? 'Overage' : 'Shortage'}
                      </span>
                      {Math.abs(v) > 0.01 && (
                        <span className="font-black text-base">{v > 0 ? '+' : ''}{v.toFixed(2)}L</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Save button */}
          <Button onClick={handleSave} disabled={saving}
            className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50 mb-6 flex items-center justify-center gap-2">
            {saving ? <Loader2 className="w-7 h-7 animate-spin" /> : <><Save className="w-6 h-6" /> Save Shift</>}
          </Button>

          {/* Offline queue badge */}
          {pendingSync && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 text-sm font-semibold flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              {getQueue().length} shift{getQueue().length > 1 ? 's' : ''} queued — will auto-sync when online
            </div>
          )}

          {/* History toggle */}
          <button
            onClick={() => { if (showHistory) setShowHistory(false); else loadHistory(); }}
            className="flex items-center justify-between w-full neumorphic px-5 py-4 mb-4 active:neumorphic-inset transition-all rounded-3xl">
            <div className="flex items-center gap-3">
              <History className="w-5 h-5 text-primary" />
              <span className="font-bold text-foreground">Shift History</span>
            </div>
            {showHistory ? <ChevronUp className="w-5 h-5 text-muted-foreground" /> : <ChevronDown className="w-5 h-5 text-muted-foreground" />}
          </button>

          {showHistory && (
            <div className="space-y-3 pb-8">
              {historyLoading ? (
                <div className="flex justify-center p-6"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
              ) : history.length === 0 ? (
                <div className="text-center p-6 text-muted-foreground text-sm">No history yet.</div>
              ) : (
                (() => {
                  const grouped = new Map<string, any[]>();
                  for (const row of history) {
                    const k = `${row.shiftDate}||${row.shift}`;
                    if (!grouped.has(k)) grouped.set(k, []);
                    grouped.get(k)!.push(row);
                  }
                  return Array.from(grouped.entries()).slice(0, 25).map(([key, items]) => {
                    const [date, shiftId] = key.split('||');
                    const shiftLabel = SHIFTS.find(s => s.id === shiftId)?.label ?? shiftId;
                    const isEditing = editingKey === key;

                    return (
                      <div key={key} className="neumorphic p-4 rounded-2xl">
                        {/* Header row */}
                        <div className="flex justify-between items-center mb-3">
                          <div className="flex flex-col gap-1.5">
                            <span className="font-bold text-sm text-foreground">{date}</span>
                            {isEditing && editShift ? (
                              /* Shift picker pills — only visible in edit mode */
                              <div className="flex gap-1">
                                {SHIFTS.map(s => (
                                  <button
                                    key={s.id}
                                    onClick={() => setEditShift(s.id)}
                                    className={`text-[9px] font-bold px-2 py-1 rounded-full transition-all ${
                                      editShift === s.id
                                        ? 'bg-primary text-white'
                                        : 'bg-input text-muted-foreground active:bg-primary/20'
                                    }`}
                                  >
                                    {s.label}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-muted-foreground bg-input px-2 py-1 rounded-full w-fit">{shiftLabel}</span>
                            )}
                          </div>
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => { setEditingKey(null); setEditDraft(null); setEditShift(null); }}
                                className="w-8 h-8 rounded-full neumorphic flex items-center justify-center active:neumorphic-inset transition-all"
                              >
                                <X className="w-4 h-4 text-muted-foreground" />
                              </button>
                              <button
                                onClick={() => saveHistoryEdit(items)}
                                disabled={editSaving}
                                className="w-8 h-8 rounded-full bg-primary flex items-center justify-center active:opacity-70 transition-opacity disabled:opacity-40"
                              >
                                {editSaving
                                  ? <Loader2 className="w-4 h-4 text-white animate-spin" />
                                  : <Check className="w-4 h-4 text-white" />}
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => { startEdit(items); setEditingKey(key); }}
                              className="w-8 h-8 rounded-full neumorphic flex items-center justify-center active:neumorphic-inset transition-all"
                            >
                              <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
                            </button>
                          )}
                        </div>

                        {isEditing && editDraft ? (
                          /* ── Inline edit form ── */
                          <div className="space-y-3">
                            {FUEL_TYPES.map(ft => {
                              const e = editDraft[ft.id];
                              const calcEnding = calcEnd(e.beginningLevel, e.dischargeLevel, e.sales);
                              const variance = calcVariance(calcEnding, e.actualEnding);
                              return (
                                <div key={ft.id} className="neumorphic-inset rounded-xl p-3">
                                  <div className="flex items-center gap-1.5 mb-2">
                                    <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ft.color }} />
                                    <span className="text-xs font-bold capitalize text-foreground">{ft.label}</span>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    {[
                                      { field: 'beginningLevel' as const, label: 'Begin (L)' },
                                      { field: 'dischargeLevel' as const, label: 'Discharge (L)' },
                                      { field: 'sales' as const, label: 'Sales (L)' },
                                      { field: 'actualEnding' as const, label: 'Actual End (L)' },
                                    ].map(({ field, label }) => (
                                      <div key={field}>
                                        <p className="text-[9px] font-semibold text-muted-foreground mb-0.5 uppercase tracking-wide">{label}</p>
                                        <Input
                                          type="number"
                                          inputMode="decimal"
                                          value={e[field]}
                                          onChange={ev => updateEditDraft(ft.id, field, ev.target.value)}
                                          className="h-8 text-sm font-semibold border-none bg-background neumorphic-inset px-2 rounded-lg"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                  {/* Live calculated ending + variance preview */}
                                  {calcEnding !== null && (
                                    <div className="mt-2 flex items-center justify-between text-[10px]">
                                      <span className="text-muted-foreground">Calc. ending: <strong>{calcEnding.toFixed(2)}L</strong></span>
                                      {variance !== null && Math.abs(variance) > 0.01 && (
                                        <span className={`font-bold ${variance > 0 ? 'text-blue-600' : 'text-red-600'}`}>
                                          {variance > 0 ? '+' : ''}{variance.toFixed(2)}L
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          /* ── Read-only summary cards ── */
                          <div className="grid grid-cols-3 gap-2">
                            {items.map((item: any) => {
                              const ftColor = FUEL_TYPES.find(f => f.id === item.fuelType)?.color ?? '#888';
                              const v = item.variance ?? 0;
                              return (
                                <div key={item.id} className="neumorphic-inset rounded-xl p-2 text-center">
                                  <div className="flex items-center justify-center gap-1 mb-1">
                                    <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ftColor }} />
                                    <span className="text-[10px] font-bold capitalize text-foreground">{item.fuelType}</span>
                                  </div>
                                  <div className="text-sm font-black text-foreground">{Number(item.actualEnding).toFixed(1)}L</div>
                                  {Math.abs(v) > 0.05 && (
                                    <div className={`text-[10px] font-semibold ${v > 0 ? 'text-blue-600' : 'text-red-600'}`}>
                                      {v > 0 ? '+' : ''}{Number(v).toFixed(1)}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {!isEditing && items[0]?.staffName && (
                          <div className="mt-2 text-[10px] text-muted-foreground text-right">{items[0].staffName}</div>
                        )}
                      </div>
                    );
                  });
                })()
              )}
            </div>
          )}
        </>
      ) : (
        /* PIN not yet entered — show nothing interactive */
        <div className="flex-1 flex flex-col items-center justify-center gap-3 py-20 text-center">
          <div className="w-16 h-16 rounded-full neumorphic flex items-center justify-center mb-2">
            <Loader2 className="w-6 h-6 text-primary animate-spin" />
          </div>
          <p className="text-sm font-semibold text-muted-foreground">Enter your PIN to continue</p>
        </div>
      )}

      <PinPad open={showPin} onOpenChange={(open) => {
        // If dismissed without a successful PIN, go back to dashboard.
        // Must use the ref — activeStaff state is stale in this closure
        // because React batches the setActiveStaff + onOpenChange calls together.
        if (!open && !pinSucceeded.current) { clearStaffSession(); setLocation('/dashboard'); }
        pinSucceeded.current = false;
        setShowPin(open);
      }} onSuccess={(staff) => {
        pinSucceeded.current = true;
        setActiveStaff(staff);
        setShowPin(false);
      }} />
    </div>
  );
}

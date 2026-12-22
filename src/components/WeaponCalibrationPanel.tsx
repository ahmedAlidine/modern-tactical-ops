import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, Save, SlidersHorizontal, X } from 'lucide-react';
import {
  DEFAULT_HAND_GRIP_SOCKET_TUNING,
  HandGripSocketTuning,
  HandGripSocketTuningKey,
  clampHandGripSocketTuning,
  formatWeaponCalibrationCode,
  parseWeaponCalibrationCode,
} from '../scene/handGripSocket';

interface WeaponCalibrationPanelProps {
  open: boolean;
  weaponKey: HandGripSocketTuningKey;
  weaponLabel: string;
  tuning: HandGripSocketTuning;
  onChange: (weaponKey: HandGripSocketTuningKey, next: HandGripSocketTuning) => void;
  onSave: (weaponKey: HandGripSocketTuningKey, next: HandGripSocketTuning) => void;
  onReset: (weaponKey: HandGripSocketTuningKey) => void;
  onClose: () => void;
}

interface AxisRowProps {
  label: string;
  valueCm: number;
  minCm: number;
  maxCm: number;
  stepCm?: number;
  unit?: string;
  negativeHint: string;
  positiveHint: string;
  onValueChange: (val: number) => void;
  testId: string;
}

const AxisRow: React.FC<AxisRowProps> = ({
  label,
  valueCm,
  minCm,
  maxCm,
  stepCm = 0.5,
  unit = 'سم',
  negativeHint,
  positiveHint,
  onValueChange,
  testId,
}) => {
  const display = `${valueCm > 0 ? '+' : ''}${Math.round(valueCm * 10) / 10} ${unit}`;
  const bump = (delta: number) => {
    const next = Math.max(minCm, Math.min(maxCm, Math.round((valueCm + delta) * 10) / 10));
    onValueChange(next);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-slate-200">{label}</span>
        <span dir="ltr" className="font-mono font-bold text-amber-300 tabular-nums">
          {display}
        </span>
      </div>
      <div dir="ltr" className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => bump(-1)}
          aria-label={`${label} ${negativeHint}`}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-[10px] font-bold text-slate-100 active:scale-95 cursor-pointer shrink-0"
        >
          -1
        </button>
        <input
          type="range"
          data-testid={testId}
          min={minCm}
          max={maxCm}
          step={stepCm}
          value={valueCm}
          onChange={(e) => onValueChange(Number(e.target.value))}
          className="w-full h-1.5 accent-amber-400 cursor-pointer"
        />
        <button
          type="button"
          onClick={() => bump(1)}
          aria-label={`${label} ${positiveHint}`}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-[10px] font-bold text-slate-100 active:scale-95 cursor-pointer shrink-0"
        >
          +1
        </button>
      </div>
      <div className="flex items-center justify-between text-[9px] text-slate-400 px-8">
        <span>{positiveHint}</span>
        <span>{negativeHint}</span>
      </div>
    </div>
  );
};

/**
 * Compact in-game weapon & dual-hand forward/back calibration panel.
 * Uses solid rgba surfaces (zero backdrop-filter) so WebGL performance stays smooth.
 */
export const WeaponCalibrationPanel: React.FC<WeaponCalibrationPanelProps> = ({
  open,
  weaponKey,
  weaponLabel,
  tuning,
  onChange,
  onSave,
  onReset,
  onClose,
}) => {
  const [showFine, setShowFine] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [codeStatus, setCodeStatus] = useState<'idle' | 'applied' | 'error'>('idle');

  const liveCode = useMemo(
    () => formatWeaponCalibrationCode(weaponKey, tuning),
    [weaponKey, tuning]
  );

  useEffect(() => {
    setCodeDraft(liveCode);
    setCodeStatus('idle');
  }, [liveCode]);

  if (!open) return null;

  // Player-friendly sign: positive slider = forward (-Z), negative slider = backward (+Z)
  const weaponFwdCm = Math.round(-(tuning.position.z * 100) * 10) / 10;
  const weaponUpCm = Math.round(tuning.position.y * 100 * 10) / 10;
  const weaponRightCm = Math.round(tuning.position.x * 100 * 10) / 10;
  const rHandFwdCm = Math.round(-((tuning.rightHandZ ?? 0) * 100) * 10) / 10;
  const lHandFwdCm = Math.round(-((tuning.leftHandZ ?? 0) * 100) * 10) / 10;
  const bothHandsFwdCm = Math.round(((rHandFwdCm + lHandFwdCm) / 2) * 10) / 10;

  const updateTuning = (patch: Partial<HandGripSocketTuning>) => {
    const next = clampHandGripSocketTuning({
      position: patch.position ?? tuning.position,
      rotationDeg: patch.rotationDeg ?? tuning.rotationDeg,
      rightHandZ: patch.rightHandZ !== undefined ? patch.rightHandZ : tuning.rightHandZ,
      leftHandZ: patch.leftHandZ !== undefined ? patch.leftHandZ : tuning.leftHandZ,
    });
    onChange(weaponKey, next);
  };

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(liveCode).then(
        () => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        },
        () => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        }
      );
    } else {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleApplyCode = () => {
    const parsed = parseWeaponCalibrationCode(codeDraft);
    if (!parsed) {
      setCodeStatus('error');
      return;
    }
    const targetKey = parsed.weaponKey ?? weaponKey;
    onChange(targetKey, parsed.tuning);
    setCodeStatus('applied');
    window.setTimeout(() => setCodeStatus('idle'), 1800);
  };

  const handleSave = () => {
    onSave(weaponKey, tuning);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1800);
  };

  const handleReset = () => {
    onReset(weaponKey);
    onChange(weaponKey, DEFAULT_HAND_GRIP_SOCKET_TUNING);
    setCodeStatus('idle');
  };

  return (
    <div
      dir="rtl"
      data-testid="weapon-calibration-panel"
      style={{
        background: 'rgba(11, 18, 32, 0.92)',
        border: '1px solid rgba(251, 191, 36, 0.42)',
      }}
      className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 sm:left-4 sm:translate-x-0 z-30 w-[calc(100%-20px)] max-w-[332px] max-h-[68%] sm:max-h-[82%] overflow-y-auto rounded-2xl p-2.5 text-white shadow-[0_14px_40px_rgba(0,0,0,0.72)] select-none"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-700/80">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="truncate">
            <div className="text-xs font-black text-amber-300 leading-tight">
              معايرة السلاح واليدين
            </div>
            <div className="text-[10px] text-slate-300 font-semibold leading-tight">
              السلاح الحالي: <span className="text-white">{weaponLabel}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق أداة المعايرة"
          className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary controls */}
      <div className="space-y-1.5">
        <AxisRow
          label="السلاح + اليدين (أمام / خلف)"
          valueCm={weaponFwdCm}
          minCm={-30}
          maxCm={30}
          negativeHint="خلف -"
          positiveHint="أمام +"
          testId="cal-weapon-fwd"
          onValueChange={(fwdCm) =>
            updateTuning({
              position: { ...tuning.position, z: -(fwdCm / 100) },
            })
          }
        />

        <AxisRow
          label="تقديم / إرجاع اليدين معاً"
          valueCm={bothHandsFwdCm}
          minCm={-20}
          maxCm={20}
          negativeHint="خلف -"
          positiveHint="أمام +"
          testId="cal-hands-fwd"
          onValueChange={(fwdCm) => {
            const zMeters = -(fwdCm / 100);
            updateTuning({ rightHandZ: zMeters, leftHandZ: zMeters });
          }}
        />

        <AxisRow
          label="ارتفاع السلاح (أعلى / أسفل)"
          valueCm={weaponUpCm}
          minCm={-25}
          maxCm={25}
          negativeHint="أسفل -"
          positiveHint="أعلى +"
          testId="cal-weapon-up"
          onValueChange={(upCm) =>
            updateTuning({
              position: { ...tuning.position, y: upCm / 100 },
            })
          }
        />

        <AxisRow
          label="إزاحة السلاح (يمين / يسار)"
          valueCm={weaponRightCm}
          minCm={-25}
          maxCm={25}
          negativeHint="يسار -"
          positiveHint="يمين +"
          testId="cal-weapon-right"
          onValueChange={(rightCm) =>
            updateTuning({
              position: { ...tuning.position, x: rightCm / 100 },
            })
          }
        />

        {/* Expandable per-hand & rotation fine tuning */}
        <button
          type="button"
          onClick={() => setShowFine((prev) => !prev)}
          className="w-full py-1 px-2 rounded-lg bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 text-[10px] font-bold text-slate-200 flex items-center justify-between cursor-pointer"
        >
          <span>تحكم دقيق لكل يد وزاوية السلاح</span>
          <span>{showFine ? '▲' : '▼'}</span>
        </button>

        {showFine && (
          <div className="space-y-2.5 pt-1 border-t border-slate-800">
            <AxisRow
              label="اليد اليمنى (أمام / خلف)"
              valueCm={rHandFwdCm}
              minCm={-20}
              maxCm={20}
              negativeHint="خلف -"
              positiveHint="أمام +"
              testId="cal-rhand-fwd"
              onValueChange={(fwdCm) =>
                updateTuning({ rightHandZ: -(fwdCm / 100) })
              }
            />
            <AxisRow
              label="اليد اليسرى (أمام / خلف)"
              valueCm={lHandFwdCm}
              minCm={-20}
              maxCm={20}
              negativeHint="خلف -"
              positiveHint="أمام +"
              testId="cal-lhand-fwd"
              onValueChange={(fwdCm) =>
                updateTuning({ leftHandZ: -(fwdCm / 100) })
              }
            />
            <AxisRow
              label="ميل السلاح للأعلى / الأسفل"
              valueCm={tuning.rotationDeg.x}
              minCm={-30}
              maxCm={30}
              stepCm={1}
              unit="°"
              negativeHint="أسفل -"
              positiveHint="أعلى +"
              testId="cal-weapon-pitch"
              onValueChange={(deg) =>
                updateTuning({
                  rotationDeg: { ...tuning.rotationDeg, x: deg },
                })
              }
            />
            <AxisRow
              label="لف السلاح يمين / يسار"
              valueCm={tuning.rotationDeg.y}
              minCm={-30}
              maxCm={30}
              stepCm={1}
              unit="°"
              negativeHint="يمين -"
              positiveHint="يسار +"
              testId="cal-weapon-yaw"
              onValueChange={(deg) =>
                updateTuning({
                  rotationDeg: { ...tuning.rotationDeg, y: deg },
                })
              }
            />
          </div>
        )}

        {/* Calibration Code Box */}
        <div className="pt-2 border-t border-slate-700/80 space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold text-amber-300">كود المعايرة</span>
            {codeStatus === 'applied' && (
              <span className="text-emerald-400 font-bold">تم التطبيق ✓</span>
            )}
            {codeStatus === 'error' && (
              <span className="text-rose-400 font-bold">كود غير صالح</span>
            )}
          </div>
          <textarea
            dir="ltr"
            rows={2}
            data-testid="cal-code-input"
            value={codeDraft}
            onChange={(e) => {
              setCodeDraft(e.target.value);
              if (codeStatus !== 'idle') setCodeStatus('idle');
            }}
            spellCheck={false}
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 font-mono text-[10px] leading-tight text-amber-200 focus:outline-none focus:border-amber-400 resize-none"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="cal-copy-btn"
              onClick={handleCopy}
              className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-100 flex items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'تم النسخ' : 'نسخ الكود'}</span>
            </button>
            <button
              type="button"
              data-testid="cal-apply-btn"
              onClick={handleApplyCode}
              className="flex-1 py-1.5 rounded-lg bg-sky-700/80 hover:bg-sky-600 border border-sky-400/60 text-[10px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer active:scale-95"
            >
              <span>تطبيق الكود</span>
            </button>
          </div>
        </div>

        {/* Save / Reset Actions */}
        <div className="flex items-center gap-1.5 pt-1">
          <button
            type="button"
            data-testid="cal-save-btn"
            onClick={handleSave}
            className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-300/70 text-[11px] font-black text-white flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
          >
            {savedFeedback ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{savedFeedback ? 'تم الحفظ ✓' : 'حفظ المعايرة'}</span>
          </button>
          <button
            type="button"
            data-testid="cal-reset-btn"
            onClick={handleReset}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1 cursor-pointer active:scale-95"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>تصفير</span>
          </button>
        </div>
      </div>
    </div>
  );
};

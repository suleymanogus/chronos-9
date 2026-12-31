import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as echarts from 'echarts';
import { Delete, Send, RotateCcw } from 'lucide-react';

export interface PsychometryDeckProps {
  isDark: boolean;
  trust: number;
  panic: number;
  dtmfBuffer: string;
  onDtmfAppend: (key: string) => void;
  onDtmfClear: () => void;
  onDtmfBackspace: () => void;
  onDtmfSubmit: (code: string) => void;
  trustOverride: boolean;
  panicOverride: boolean;
  onToggleTrustOverride: () => void;
  onTogglePanicOverride: () => void;
}

const DTMF_FREQS: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
};

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

interface RadialGaugeProps {
  label: string;
  value: number;
  subTop: string;
  subBottom: string;
  accent: 'cyan' | 'crimson';
  isDark: boolean;
  toggleActive: boolean;
  onToggle: () => void;
}

const RadialGauge: React.FC<RadialGaugeProps> = ({
  label,
  value,
  subTop,
  subBottom,
  accent,
  isDark,
  toggleActive,
  onToggle,
}) => {
  const clamped = Math.max(0, Math.min(100, value));
  const r = 38;
  const cx = 50;
  const cy = 50;
  const startAngle = 135;
  const sweepMax = 270;
  const circumference = 2 * Math.PI * r;
  const arcLen = (sweepMax / 360) * circumference;
  const filledLen = (clamped / 100) * arcLen;

  const strokeColor =
    accent === 'cyan'
      ? isDark
        ? '#38BDF8'
        : '#1D4ED8'
      : isDark
        ? '#F43F5E'
        : '#BE123C';

  const trackColor = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.11)';

  return (
    <div className="flex flex-col items-center">
      <span
        className={`mb-1 font-mono text-[11px] font-bold tracking-[0.16em] ${
          accent === 'cyan'
            ? isDark
              ? 'text-cyan-300'
              : 'text-blue-700'
            : isDark
              ? 'text-rose-400'
              : 'text-rose-700'
        }`}
      >
        {label}
      </span>

      <div className="relative h-[96px] w-[96px]">
        <svg viewBox="0 0 100 100" className="h-full w-full">
          {/* Outer subtle accent ring */}
          <circle
            cx={cx}
            cy={cy}
            r={44}
            fill="none"
            stroke={strokeColor}
            strokeOpacity={isDark ? 0.22 : 0.18}
            strokeWidth="1.2"
            strokeDasharray={`${(270 / 360) * (2 * Math.PI * 44)} ${2 * Math.PI * 44}`}
            transform={`rotate(${startAngle} ${cx} ${cy})`}
          />
          {/* Track Arc */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={trackColor}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} ${circumference}`}
            transform={`rotate(${startAngle} ${cx} ${cy})`}
          />
          {/* Value Arc */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${filledLen} ${circumference}`}
            transform={`rotate(${startAngle} ${cx} ${cy})`}
            style={{
              transition: 'stroke-dasharray 450ms cubic-bezier(0.22, 1, 0.36, 1)',
              filter: isDark ? `drop-shadow(0 0 6px ${strokeColor})` : 'none',
            }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span
            className={`font-mono text-xl font-bold tracking-tight ${
              accent === 'cyan'
                ? isDark
                  ? 'text-cyan-200'
                  : 'text-blue-800'
                : isDark
                  ? 'text-rose-300'
                  : 'text-rose-800'
            }`}
          >
            {Math.round(clamped)}%
          </span>
        </div>
      </div>

      <div className="mt-0.5 text-center leading-tight">
        <div
          className={`font-mono text-[10px] font-semibold tracking-wider ${
            isDark ? 'text-slate-200' : 'text-slate-800'
          }`}
        >
          {subTop}
        </div>
        <div
          className={`font-mono text-[9px] tracking-wider ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {subBottom}
        </div>
      </div>

      {/* Interactive Avionics Pill Toggle */}
      <button
        type="button"
        onClick={onToggle}
        aria-label={`Toggle ${label} stabilizer`}
        className={`mt-2 flex h-4 w-9 items-center rounded-full border p-0.5 transition-colors ${
          isDark
            ? 'border-slate-700 bg-slate-900/90'
            : 'border-slate-300 bg-slate-200/90'
        }`}
      >
        <span
          className={`h-2.5 w-2.5 rounded-full transition-transform ${
            toggleActive ? 'translate-x-4' : 'translate-x-0'
          } ${
            accent === 'cyan'
              ? isDark
                ? 'bg-cyan-400 shadow-[0_0_6px_#38BDF8]'
                : 'bg-blue-600'
              : isDark
                ? 'bg-rose-400 shadow-[0_0_6px_#F43F5E]'
                : 'bg-rose-600'
          }`}
        />
      </button>
    </div>
  );
};

export const PsychometryDeck: React.FC<PsychometryDeckProps> = ({
  isDark,
  trust,
  panic,
  dtmfBuffer,
  onDtmfAppend,
  onDtmfClear,
  onDtmfBackspace,
  onDtmfSubmit,
  trustOverride,
  panicOverride,
  onToggleTrustOverride,
  onTogglePanicOverride,
}) => {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [lastFreqs, setLastFreqs] = useState<[number, number]>([697, 1209]);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const playDtmfTone = useCallback((key: string) => {
    const pair = DTMF_FREQS[key];
    if (!pair) return;
    setLastFreqs(pair);
    setActiveKey(key);
    window.setTimeout(() => setActiveKey(null), 160);

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(pair[0], now);
      osc2.frequency.setValueAtTime(pair[1], now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.17);
      osc2.stop(now + 0.17);
    } catch {
      // Ignore Web Audio restriction if browser blocks autoplay
    }
  }, []);

  const handleKeyPress = (key: string) => {
    playDtmfTone(key);
    onDtmfAppend(key);
  };

  const formattedBuffer = dtmfBuffer ? dtmfBuffer.split('').join('-') : '---';

  const trustTier =
    trust >= 75
      ? ['COOPERATIVE', 'HIGH AFFINITY']
      : trust >= 45
        ? ['CAUTIOUS', 'STABLE LINK']
        : ['HOSTILE', 'LOW AFFINITY'];

  const panicTier =
    panic >= 65
      ? ['CRITICAL', 'BREACH RISK']
      : panic >= 35
        ? ['ELEVATED', 'CRITICAL THRESHOLD']
        : ['NOMINAL', 'CALM BASELINE'];

  return (
    <div
      className={`flex h-full flex-col justify-between rounded-xl border p-3.5 transition-colors ${
        isDark
          ? 'border-cyan-500/25 bg-[#0A1324]/95 text-slate-100'
          : 'border-slate-300/90 bg-white text-slate-900 shadow-sm'
      }`}
    >
      {/* Header */}
      <div
        className={`mb-2.5 flex items-center justify-between border-b pb-2 ${
          isDark ? 'border-cyan-500/20' : 'border-slate-200'
        }`}
      >
        <h2
          className={`font-mono text-xs font-bold tracking-[0.16em] uppercase ${
            isDark ? 'text-slate-100' : 'text-slate-900'
          }`}
        >
          DTMF CIPHER CONSOLE
        </h2>
        <span
          className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
            isDark
              ? 'bg-cyan-500/15 text-cyan-300'
              : 'bg-blue-50 text-blue-700 border border-blue-200'
          }`}
        >
          ITU-T DUAL
        </span>
      </div>

      {/* Keypad + Frequency Readout Row */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="grid flex-1 grid-cols-3 gap-1.5">
          {KEYPAD_KEYS.map((key) => {
            const isPressed = activeKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleKeyPress(key)}
                className={`flex h-10 items-center justify-center rounded-md border font-mono text-base font-semibold transition-all active:scale-95 ${
                  isPressed
                    ? isDark
                      ? 'border-cyan-300 bg-cyan-500/30 text-white shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                      : 'border-blue-700 bg-blue-600 text-white'
                    : isDark
                      ? 'border-slate-700/90 bg-[#0F1C33] text-slate-100 hover:border-cyan-400/60 hover:bg-[#132544]'
                      : 'border-slate-300 bg-slate-50 text-slate-900 hover:border-blue-500 hover:bg-blue-50/70'
                }`}
              >
                {key}
              </button>
            );
          })}
        </div>

        {/* Side Frequency Readout Brackets */}
        <div
          className={`flex w-[76px] flex-col justify-center gap-3 border-l pl-2 font-mono text-[10px] leading-tight ${
            isDark ? 'border-slate-700/80 text-slate-400' : 'border-slate-300 text-slate-600'
          }`}
        >
          <div>
            <div className={isDark ? 'text-cyan-300 font-semibold' : 'text-blue-700 font-semibold'}>
              {lastFreqs[0]} Hz
            </div>
            <div>{lastFreqs[1]} Hz</div>
          </div>
          <div>
            <div className={isDark ? 'text-slate-300' : 'text-slate-800'}>1336 Hz</div>
            <div>770 Hz</div>
          </div>
        </div>
      </div>

      {/* Buffer Display + Controls */}
      <div className="mt-2.5 flex items-center gap-1.5">
        <div
          className={`flex flex-1 items-center justify-between rounded-md border px-2.5 py-1.5 font-mono text-xs ${
            isDark
              ? 'border-cyan-500/30 bg-[#071020] text-cyan-200'
              : 'border-slate-300 bg-slate-50 text-slate-900'
          }`}
        >
          <span className={isDark ? 'text-slate-400 text-[10px]' : 'text-slate-500 text-[10px]'}>
            BUFFER:
          </span>
          <span className="font-bold tracking-widest">{formattedBuffer}</span>
        </div>
        <button
          type="button"
          onClick={onDtmfBackspace}
          title="Backspace"
          className={`rounded-md border p-1.5 transition-colors ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200'
              : 'border-slate-300 bg-white text-slate-600 hover:border-blue-500 hover:text-blue-700'
          }`}
        >
          <Delete className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onDtmfClear}
          title="Clear Buffer"
          className={`rounded-md border p-1.5 transition-colors ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-400/50 hover:text-rose-300'
              : 'border-slate-300 bg-white text-slate-600 hover:border-rose-500 hover:text-rose-700'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDtmfSubmit(dtmfBuffer)}
          title="Transmit Cipher"
          className={`rounded-md border px-2 py-1.5 font-mono text-[10px] font-bold transition-colors ${
            isDark
              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
              : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
          }`}
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 4 Quick Cipher Presets */}
      <div className="mt-1.5 grid grid-cols-4 gap-1">
        {[
          { code: '4829#', label: 'COOL' },
          { code: '0451#', label: 'ASTR' },
          { code: '7391#', label: 'AIRL' },
          { code: '1492#', label: 'ZERO' },
        ].map((preset) => (
          <button
            key={preset.code}
            type="button"
            onClick={() => onDtmfSubmit(preset.code)}
            className={`rounded border py-1 font-mono text-[9px] font-bold transition-colors ${
              isDark
                ? 'border-cyan-500/30 bg-[#081529] text-cyan-300 hover:border-cyan-400 hover:bg-cyan-500/20'
                : 'border-slate-300 bg-slate-50 text-blue-800 hover:border-blue-600 hover:bg-blue-50'
            }`}
            title={`Transmit ${preset.code}`}
          >
            {preset.code}
          </button>
        ))}
      </div>

      {/* Dual Radial Psychometry Gauges: TRUST & PANIC */}
      <div
        className={`mt-3 grid grid-cols-2 gap-2 border-t pt-3 ${
          isDark ? 'border-cyan-500/20' : 'border-slate-200'
        }`}
      >
        <RadialGauge
          label="TRUST"
          value={trust}
          subTop={trustTier[0]}
          subBottom={trustTier[1]}
          accent="cyan"
          isDark={isDark}
          toggleActive={trustOverride}
          onToggle={onToggleTrustOverride}
        />
        <RadialGauge
          label="PANIC"
          value={panic}
          subTop={panicTier[0]}
          subBottom={panicTier[1]}
          accent="crimson"
          isDark={isDark}
          toggleActive={panicOverride}
          onToggle={onTogglePanicOverride}
        />
      </div>
    </div>
  );
};

/* ============================================================================
   BOTTOM 4-CARD ECHARTS TELEMETRY STRIP
   (HULL INTEGRITY, REACTOR THERMAL LOAD, OXYGEN PRESSURE, DECRYPTION PROGRESS)
   ============================================================================ */

export interface TelemetryStripProps {
  isDark: boolean;
  hullIntegrity: number;
  reactorLoad: number;
  oxygenKpa: number;
  decryptionProgress: number;
  hexStream: string;
}

export const TelemetryStrip: React.FC<TelemetryStripProps> = ({
  isDark,
  hullIntegrity,
  reactorLoad,
  oxygenKpa,
  decryptionProgress,
  hexStream,
}) => {
  const thermalRef = useRef<HTMLDivElement | null>(null);
  const oxygenRef = useRef<HTMLDivElement | null>(null);

  // ECharts: Reactor Thermal Load Bar Spectrum (Cyan -> Crimson)
  useEffect(() => {
    if (!thermalRef.current) return;
    const chart = echarts.init(thermalRef.current);

    const baseBars = [
      34, 62, 48, 38, 28, 32, 46, 74, 88, 65, 58, 42, 36, 49, 54, 41, 35, 52, 66, 48, 72, 82, 64,
    ];
    const scale = Math.max(0.65, Math.min(1.3, reactorLoad / 42.8));
    const data = baseBars.map((val, idx) => {
      const v = Math.min(100, Math.round(val * scale));
      const isHot = idx >= 11;
      return {
        value: v,
        itemStyle: {
          color: isHot
            ? isDark
              ? '#F43F5E'
              : '#BE123C'
            : isDark
              ? '#38BDF8'
              : '#1D4ED8',
          borderRadius: [2, 2, 0, 0],
        },
      };
    });

    chart.setOption({
      animationDuration: 400,
      grid: { left: 2, right: 2, top: 4, bottom: 2 },
      xAxis: { type: 'category', show: false, data: data.map((_, i) => i) },
      yAxis: { type: 'value', show: false, max: 100 },
      series: [
        {
          type: 'bar',
          data,
          barWidth: '68%',
          showBackground: true,
          backgroundStyle: {
            color: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.06)',
            borderRadius: [2, 2, 0, 0],
          },
        },
      ],
    });

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(thermalRef.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [isDark, reactorLoad]);

  // ECharts: Oxygen Pressure Smooth Area Curve
  useEffect(() => {
    if (!oxygenRef.current) return;
    const chart = echarts.init(oxygenRef.current);
    const seriesData = [
      98.2, 99.1, 99.8, 99.6, 100.3, 100.8, 101.2, oxygenKpa,
    ];
    const lineColor = isDark ? '#38BDF8' : '#1D4ED8';

    chart.setOption({
      animationDuration: 450,
      grid: { left: 2, right: 2, top: 6, bottom: 2 },
      xAxis: { type: 'category', show: false, boundaryGap: false, data: seriesData.map((_, i) => i) },
      yAxis: { type: 'value', show: false, min: 97, max: 103 },
      series: [
        {
          type: 'line',
          smooth: 0.45,
          symbol: 'none',
          data: seriesData,
          lineStyle: { width: 2, color: lineColor },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: isDark ? 'rgba(56, 189, 248, 0.35)' : 'rgba(29, 78, 216, 0.25)' },
              { offset: 1, color: isDark ? 'rgba(56, 189, 248, 0.02)' : 'rgba(29, 78, 216, 0.02)' },
            ]),
          },
        },
      ],
    });

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(oxygenRef.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [isDark, oxygenKpa]);

  const cardClass = isDark
    ? 'rounded-xl border border-cyan-500/25 bg-[#0A1324]/95 px-3.5 py-2.5 text-slate-100'
    : 'rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm';

  const titleClass = `font-mono text-[10px] font-bold tracking-[0.15em] uppercase ${
    isDark ? 'text-slate-300' : 'text-slate-600'
  }`;

  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {/* Card 1: HULL INTEGRITY */}
      <div className={cardClass}>
        <div className={titleClass}>HULL INTEGRITY</div>
        <div className="mt-2 flex items-center gap-3">
          {/* Wireframe Stress Grid */}
          <div
            className={`relative h-12 w-24 shrink-0 overflow-hidden rounded border ${
              isDark ? 'border-cyan-500/30 bg-[#071121]' : 'border-slate-300 bg-slate-100'
            }`}
          >
            <svg viewBox="0 0 96 48" className="h-full w-full">
              <defs>
                <radialGradient id="c9-hull-heat" cx="50%" cy="50%" r="48%">
                  <stop offset="0%" stopColor={isDark ? '#38BDF8' : '#1D4ED8'} stopOpacity="0.65" />
                  <stop offset="100%" stopColor={isDark ? '#38BDF8' : '#1D4ED8'} stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="96" height="48" fill="url(#c9-hull-heat)" />
              {Array.from({ length: 9 }, (_, i) => (
                <line
                  key={`v-${i}`}
                  x1={i * 12}
                  y1="0"
                  x2={i * 12}
                  y2="48"
                  stroke={isDark ? '#38BDF8' : '#1D4ED8'}
                  strokeOpacity="0.28"
                  strokeWidth="0.7"
                />
              ))}
              {Array.from({ length: 5 }, (_, i) => (
                <line
                  key={`h-${i}`}
                  x1="0"
                  y1={i * 12}
                  x2="96"
                  y2={i * 12}
                  stroke={isDark ? '#38BDF8' : '#1D4ED8'}
                  strokeOpacity="0.28"
                  strokeWidth="0.7"
                />
              ))}
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span
                className={`font-mono text-lg font-bold leading-none ${
                  isDark ? 'text-cyan-300' : 'text-blue-700'
                }`}
              >
                {hullIntegrity.toFixed(1)}%
              </span>
              <span
                className={`font-mono text-[10px] font-semibold ${
                  isDark ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                {hullIntegrity >= 90 ? 'NOMINAL' : 'STRESSED'}
              </span>
            </div>
            <div
              className={`mt-1 font-mono text-[9.5px] ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              STRUCTURAL STRESS: {hullIntegrity >= 90 ? 'LOW' : 'ELEVATED'}
            </div>
          </div>
        </div>
      </div>

      {/* Card 2: REACTOR THERMAL LOAD */}
      <div className={cardClass}>
        <div className="flex items-center justify-between">
          <span className={titleClass}>REACTOR THERMAL LOAD</span>
          <span
            className={`font-mono text-[10px] font-semibold ${
              reactorLoad > 70
                ? isDark
                  ? 'text-rose-400'
                  : 'text-rose-700'
                : isDark
                  ? 'text-cyan-300'
                  : 'text-blue-700'
            }`}
          >
            {reactorLoad.toFixed(1)}%
          </span>
        </div>
        <div ref={thermalRef} className="mt-1.5 h-10 w-full" />
        <div
          className={`mt-1 font-mono text-[9.5px] ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {reactorLoad.toFixed(1)}% CAPACITY / {reactorLoad > 70 ? 'HIGH LOAD' : 'OPTIMAL'}
        </div>
      </div>

      {/* Card 3: OXYGEN PRESSURE */}
      <div className={cardClass}>
        <div className={titleClass}>OXYGEN PRESSURE</div>
        <div className="mt-1.5 flex items-center gap-3">
          <div ref={oxygenRef} className="h-12 w-24 shrink-0" />
          <div className="min-w-0">
            <div
              className={`font-mono text-lg font-bold leading-none ${
                isDark ? 'text-cyan-300' : 'text-blue-700'
              }`}
            >
              {oxygenKpa.toFixed(1)} kPa
            </div>
            <div
              className={`mt-1 font-mono text-[9.5px] ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              O2: 21.2% / STABLE
            </div>
          </div>
        </div>
      </div>

      {/* Card 4: DECRYPTION PROGRESS */}
      <div className={cardClass}>
        <div className="flex items-center justify-between">
          <span className={titleClass}>DECRYPTION PROGRESS</span>
          <span
            className={`font-mono text-[10px] font-bold ${
              isDark ? 'text-cyan-300' : 'text-blue-700'
            }`}
          >
            {decryptionProgress.toFixed(1)}% COMPLETED
          </span>
        </div>
        <div
          className={`mt-2 h-2.5 w-full overflow-hidden rounded-full ${
            isDark ? 'bg-slate-800/90' : 'bg-slate-200'
          }`}
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isDark
                ? 'bg-gradient-to-r from-cyan-600 via-cyan-400 to-sky-300 shadow-[0_0_10px_#38BDF8]'
                : 'bg-gradient-to-r from-blue-700 to-blue-500'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, decryptionProgress))}%` }}
          />
        </div>
        <div
          className={`mt-1.5 truncate font-mono text-[9px] tracking-wider ${
            isDark ? 'text-slate-500' : 'text-slate-500'
          }`}
        >
          {hexStream}
        </div>
      </div>
    </div>
  );
};

export default PsychometryDeck;
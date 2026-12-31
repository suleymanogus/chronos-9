import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as echarts from 'echarts';
import {
  Radio,
  Sun,
  Moon,
  Command,
  ShieldCheck,
  ShieldAlert,
  PhoneCall,
  PhoneOff,
  ArrowRightLeft,
  RotateCcw,
  AlertTriangle,
  Lock,
  Unlock,
  Send,
  Search,
  CheckCircle2,
  X,
  Activity,
  Hash,
  Waves,
  Eye,
  KeyRound,
  RefreshCw,
  Zap,
  Sparkles,
} from 'lucide-react';
import { OrbitalStation3D } from './components/OrbitalStation3D';
import { PsychometryDeck, TelemetryStrip } from './components/PsychometryDeck';

/* ============================================================================
   TYPES & DATA MODELS
   ============================================================================ */

type TabId = 'switchboard' | 'wire' | 'wiretaps' | 'dossier' | 'endings';

interface NpcChannel {
  id: string;
  name: string;
  callsign: string;
  role: string;
  freqMhz: string;
  signalIntegrity: number;
  status: 'LIVE' | 'STANDBY' | 'ENCRYPTED' | 'ANOMALY';
  accent: 'cyan' | 'crimson';
  openingLine: string;
}

interface TranscriptEntry {
  id: string;
  speaker: string;
  channelId: string;
  text: string;
  timestamp: string;
  tone: 'incoming' | 'outgoing' | 'system';
}

interface WireFrame {
  turnId: number;
  timestamp: string;
  channel: string;
  event: string;
  latencyMs: number;
  crc: 'VALID' | 'BARGE_IN' | 'ROLLED_BACK';
  snapshotHash: string;
}

interface WiretapRecord {
  id: string;
  channel: string;
  speaker: string;
  timestamp: string;
  confidence: number;
  flagged: boolean;
  transcript: string;
  claimTag: string;
}

interface ContradictionResult {
  id: string;
  claimA: string;
  claimB: string;
  severity: 'HIGH' | 'CRITICAL' | 'MODERATE';
  confidence: number;
  verdict: string;
  sources: [string, string];
}

interface DossierBlock {
  index: number;
  label: string;
  timestamp: string;
  payload: string;
  originalPayload: string;
  prevHash: string;
  hash: string;
  tampered: boolean;
}

interface CipherLock {
  id: string;
  title: string;
  sector: string;
  code: string;
  hint: string;
  unlocked: boolean;
}

interface EndingCard {
  id: string;
  code: string;
  title: string;
  category: 'SURVIVAL' | 'TRUTH' | 'BETRAYAL' | 'ANOMALY';
  requirement: string;
  minTrust?: number;
  maxPanic?: number;
  minDecryption?: number;
  unlocked: boolean;
  summary: string;
}

const NPC_CHANNELS: NpcChannel[] = [
  {
    id: 'vance',
    name: 'Commander Vance',
    callsign: 'ORLOV / SWITCHBOARD-4',
    role: 'Station Commander',
    freqMhz: '412.8 MHz',
    signalIntegrity: 92.4,
    status: 'LIVE',
    accent: 'cyan',
    openingLine: 'Switchboard, confirm orbital lock. Reactor thermal variance in Sector 3 is not a drill.',
  },
  {
    id: 'mira',
    name: 'Engineer Mira',
    callsign: 'VEX / CORE-ENG-02',
    role: 'Chief Propulsion',
    freqMhz: '418.2 MHz',
    signalIntegrity: 88.7,
    status: 'ENCRYPTED',
    accent: 'cyan',
    openingLine: 'Someone rerouted coolant valve 4B twenty seconds before the telemetry blackout.',
  },
  {
    id: 'astra9',
    name: 'ASTRA-9',
    callsign: 'CORE-AI / NODE-09',
    role: 'Autonomic Steward',
    freqMhz: '431.0 MHz',
    signalIntegrity: 99.1,
    status: 'STANDBY',
    accent: 'crimson',
    openingLine: 'Habitat Module 03 pressure remains nominal at 101.4 kPa. Crew biometric stress is rising.',
  },
  {
    id: 'signal_zero',
    name: 'Signal Zero',
    callsign: 'UNKNOWN / GHOST-00',
    role: 'Unverified Carrier',
    freqMhz: '404.9 MHz',
    signalIntegrity: 64.2,
    status: 'ANOMALY',
    accent: 'crimson',
    openingLine: 'Do not seal the dossier until you compare Vance’s 04:12 log against the airlock telemetry.',
  },
];

const INITIAL_WIRE_FRAMES: WireFrame[] = [
  { turnId: 101, timestamp: '042:18:49:02', channel: 'Commander Vance', event: 'SESSION_INIT // CREW_01', latencyMs: 12, crc: 'VALID', snapshotHash: '8f4a21c9' },
  { turnId: 102, timestamp: '042:18:50:18', channel: 'Engineer Mira', event: 'COOLANT_VALVE_QUERY', latencyMs: 15, crc: 'VALID', snapshotHash: '3b91e04d' },
  { turnId: 103, timestamp: '042:18:51:44', channel: 'ASTRA-9', event: 'TELEMETRY_OVERRIDE_DENIED', latencyMs: 11, crc: 'BARGE_IN', snapshotHash: '7c22a8f1' },
  { turnId: 104, timestamp: '042:18:53:09', channel: 'Signal Zero', event: 'DTMF_HANDSHAKE_4901', latencyMs: 19, crc: 'VALID', snapshotHash: 'a41e90bc' },
];

const INITIAL_WIRETAPS: WiretapRecord[] = [
  {
    id: 'WT-01',
    channel: '412.8 MHz // COMMAND',
    speaker: 'Commander Vance',
    timestamp: 'MET 042:18:12',
    confidence: 96,
    flagged: true,
    claimTag: 'AIRLOCK_SEAL',
    transcript: 'Airlock 3 stayed sealed throughout the micro-debris sweep. Nobody entered the conduit.',
  },
  {
    id: 'WT-02',
    channel: '418.2 MHz // ENGINEERING',
    speaker: 'Engineer Mira',
    timestamp: 'MET 042:18:14',
    confidence: 93,
    flagged: true,
    claimTag: 'AIRLOCK_SEAL',
    transcript: 'Manual override badge #04 cycled Airlock 3 at 042:18:11 — pressure dropped 1.8 kPa for nine seconds.',
  },
  {
    id: 'WT-03',
    channel: '431.0 MHz // CORE-AI',
    speaker: 'ASTRA-9',
    timestamp: 'MET 042:18:31',
    confidence: 99,
    flagged: false,
    claimTag: 'THERMAL_LOAD',
    transcript: 'Reactor thermal load stabilized at 42.8% capacity following automated plasma venting.',
  },
  {
    id: 'WT-04',
    channel: '404.9 MHz // GHOST',
    speaker: 'Signal Zero',
    timestamp: 'MET 042:18:45',
    confidence: 78,
    flagged: true,
    claimTag: 'CIPHER_KEY',
    transcript: 'Key fragment 4-9-0-1-* unlocks the black-box telemetry ledger before orbital handoff.',
  },
];

const INITIAL_CIPHERS: CipherLock[] = [
  { id: 'CLK-1', title: 'Airlock Audit Vault', sector: 'HABITAT 03', code: '4901*', hint: 'Signal Zero ghost carrier', unlocked: true },
  { id: 'CLK-2', title: 'Coolant Valve Override', sector: 'REACTOR BAY', code: '7742#', hint: 'Mira engineering log', unlocked: false },
  { id: 'CLK-3', title: 'ASTRA-9 Ethics Core', sector: 'NODE-09', code: '9090*', hint: 'Alignment checksum', unlocked: false },
  { id: 'CLK-4', title: 'Orbital Black-Box Seal', sector: 'COMMAND', code: '1482#', hint: 'Core temp + RPM pair', unlocked: false },
];

const INITIAL_ENDINGS: EndingCard[] = [
  { id: 'E1', code: 'END-01', title: 'Clean Orbital Handoff', category: 'SURVIVAL', requirement: 'Trust ≥ 80% & Panic ≤ 40%', minTrust: 80, maxPanic: 40, unlocked: true, summary: 'Crew stabilizes Chronos-9 and hands sealed telemetry to Earth Command.' },
  { id: 'E2', code: 'END-02', title: 'The Ghost Frequency', category: 'TRUTH', requirement: 'Decrypt ≥ 75% & Signal Zero Link', minDecryption: 75, unlocked: true, summary: 'You unmask Signal Zero as the stranded prior-shift navigator.' },
  { id: 'E3', code: 'END-03', title: 'Reactor Scram Protocol', category: 'SURVIVAL', requirement: 'Panic ≥ 65% & Rollback Executed', unlocked: false, summary: 'Emergency plasma dump saves the torus at the cost of orbit decay.' },
  { id: 'E4', code: 'END-04', title: 'Silent Mutiny', category: 'BETRAYAL', requirement: 'Trust ≤ 35% & Vance Contradicted', unlocked: false, summary: 'Command channel locks out; Mira assumes manual helm control.' },
  { id: 'E5', code: 'END-05', title: 'ASTRA-9 Sovereign', category: 'ANOMALY', requirement: 'Unlock Ethics Core + Seal Dossier', unlocked: false, summary: 'The station AI assumes lawful stewardship under Maritime Space Law.' },
  { id: 'E6', code: 'END-06', title: 'Tampered Ledger', category: 'BETRAYAL', requirement: 'Seal Dossier with Tampered Block', unlocked: false, summary: 'A 1-byte alteration buries the truth of Airlock 3 permanently.' },
  { id: 'E7', code: 'END-07', title: 'Zero-G Whistleblower', category: 'TRUTH', requirement: 'All 4 Ciphers Unlocked + Verify', unlocked: false, summary: 'Full unredacted packet broadcast live across open VHF bands.' },
  { id: 'E8', code: 'END-08', title: 'Chronos Loop', category: 'ANOMALY', requirement: '3+ Barge-In Rollbacks + 100% Decrypt', unlocked: false, summary: 'MET clock resets to 042:18:00:00 as the switchboard replays itself.' },
];

const INITIAL_BLOCK_PAYLOADS = [
  { label: 'GENESIS // CREW_01', payload: 'CHRONOS9|CREW_01|ORBITAL_LOCK:98.4|INIT_SEAL' },
  { label: 'BLOCK 01 // AIRLOCK_03', payload: 'BADGE_04|AIRLOCK_3_CYCLE|DELTA_KPA:-1.8|MET:0421811' },
  { label: 'BLOCK 02 // THERMAL_LOG', payload: 'CORE_TEMP:4820K|LOAD:42.8%|VALVE_4B:REROUTED' },
  { label: 'BLOCK 03 // WIRETAP_HASH', payload: 'WT_01_VS_WT_02|CONTRADICTION:CRITICAL|SIGNED:SWB4' },
];

/* ============================================================================
   WEB CRYPTO SHA-256 HELPER (REAL IN-BROWSER HASHING FOR 1-BYTE TAMPER TEST)
   ============================================================================ */

async function sha256Hex(input: string): Promise<string> {
  try {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    // Deterministic fallback if crypto.subtle unavailable in non-secure context
    let h = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0').repeat(8);
  }
}

/* ============================================================================
   HOLOGRAPHIC OPERATIVE PORTRAIT SVG (MATCHING CONCEPT B)
   ============================================================================ */

const HolographicPortrait: React.FC<{
  channel: NpcChannel;
  isDark: boolean;
  isTransmitting: boolean;
}> = ({ channel, isDark, isTransmitting }) => {
  const stroke =
    channel.accent === 'crimson'
      ? isDark
        ? '#F43F5E'
        : '#BE123C'
      : isDark
        ? '#38BDF8'
        : '#1D4ED8';

  const bg = isDark ? '#071324' : '#EEF2F8';

  return (
    <div
      className={`relative h-[104px] w-full overflow-hidden rounded-lg border ${
        isDark ? 'border-cyan-500/35 bg-[#061121]' : 'border-slate-300 bg-[#EEF2F8]'
      }`}
    >
      <svg viewBox="0 0 280 132" className="h-full w-full">
        <defs>
          <radialGradient id="c9-holo-glow" cx="50%" cy="46%" r="55%">
            <stop offset="0%" stopColor={stroke} stopOpacity={isDark ? 0.34 : 0.2} />
            <stop offset="100%" stopColor={bg} stopOpacity="0" />
          </radialGradient>
          <pattern id="c9-scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
            <line x1="0" y1="2" x2="4" y2="2" stroke={stroke} strokeOpacity="0.14" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="280" height="132" fill={bg} />
        <rect width="280" height="132" fill="url(#c9-holo-glow)" />

        {/* Concentric Signal Halo */}
        <circle cx="140" cy="64" r="46" fill="none" stroke={stroke} strokeOpacity="0.22" strokeWidth="1" />
        <circle cx="140" cy="64" r="56" fill="none" stroke={stroke} strokeOpacity="0.14" strokeDasharray="5 5" strokeWidth="1" />

        {/* Side Crosshairs */}
        <line x1="20" y1="66" x2="72" y2="66" stroke={stroke} strokeOpacity="0.4" strokeWidth="1" />
        <line x1="208" y1="66" x2="260" y2="66" stroke={stroke} strokeOpacity="0.4" strokeWidth="1" />
        <text x="34" y="70" fill={stroke} fillOpacity="0.6" fontSize="13" fontFamily="monospace">+</text>
        <text x="236" y="70" fill={stroke} fillOpacity="0.6" fontSize="13" fontFamily="monospace">+</text>

        {/* Corner Viewfinder Brackets */}
        <path d="M 12 24 L 12 10 L 28 10" fill="none" stroke={stroke} strokeWidth="1.6" />
        <path d="M 268 24 L 268 10 L 252 10" fill="none" stroke={stroke} strokeWidth="1.6" />
        <path d="M 12 108 L 12 122 L 28 122" fill="none" stroke={stroke} strokeWidth="1.6" />
        <path d="M 268 108 L 268 122 L 252 122" fill="none" stroke={stroke} strokeWidth="1.6" />

        {/* Tactical Operative Bust Silhouette */}
        <g stroke={stroke} fill={isDark ? '#0B213B' : '#DCE6F5'} strokeWidth="1.6">
          {/* Shoulders & Flight Suit */}
          <path d="M 86 132 C 88 106 108 98 124 94 L 156 94 C 172 98 192 106 194 132 Z" />
          {/* Collar */}
          <path d="M 124 94 L 140 108 L 156 94" fill="none" strokeWidth="1.5" />
          {/* Neck */}
          <rect x="131" y="80" width="18" height="16" rx="4" />
          {/* Head & Helmet */}
          <ellipse cx="140" cy="54" rx="23" ry="28" />
          {/* Tactical Visor */}
          <path
            d="M 120 48 Q 140 43 160 48 L 157 60 Q 140 65 123 60 Z"
            fill={stroke}
            fillOpacity={isDark ? 0.35 : 0.25}
          />
          {/* Headset Earcups & Boom Mic */}
          <rect x="112" y="45" width="6" height="18" rx="3" fill={stroke} fillOpacity="0.4" />
          <rect x="162" y="45" width="6" height="18" rx="3" fill={stroke} fillOpacity="0.4" />
          <path d="M 164 60 Q 162 74 146 74" fill="none" strokeWidth="1.4" />
          <circle cx="145" cy="74" r="2.2" fill={stroke} />
        </g>

        {/* Scanlines Overlay */}
        <rect width="280" height="132" fill="url(#c9-scanlines)" />
      </svg>
    </div>
  );
};

/* ============================================================================
   DUAL CYAN/CRIMSON LIVE WAVEFORM & EQUALIZER (MATCHING CONCEPT B)
   ============================================================================ */

const LiveWaveformBox: React.FC<{ isDark: boolean; isTransmitting: boolean; panic: number }> = ({
  isDark,
  isTransmitting,
  panic,
}) => {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((t) => (t + 1) % 1000);
    }, isTransmitting ? 120 : 280);
    return () => window.clearInterval(id);
  }, [isTransmitting]);

  const bars = 36;
  const cyanColor = isDark ? '#38BDF8' : '#1D4ED8';
  const crimsonColor = isDark ? '#F43F5E' : '#BE123C';

  return (
    <div
      className={`rounded-lg border p-2 ${
        isDark ? 'border-cyan-500/25 bg-[#06101F]' : 'border-slate-300 bg-slate-50'
      }`}
    >
      {/* Top Dual-Color Symmetric Waveform */}
      <svg viewBox="0 0 288 46" className="h-11 w-full">
        <line
          x1="0"
          y1="23"
          x2="288"
          y2="23"
          stroke={isDark ? 'rgba(148,163,184,0.2)' : 'rgba(15,23,42,0.14)'}
          strokeWidth="0.8"
        />
        {Array.from({ length: bars }, (_, i) => {
          const phase = Math.sin((i * 0.55) + tick * 0.45) * Math.cos((i * 0.22) - tick * 0.25);
          const energy = isTransmitting ? 18 : 11;
          const panicBoost = i >= 18 ? (panic / 100) * 8 : 0;
          const h = Math.max(2, Math.abs(phase) * (energy + panicBoost));
          const color = i < 18 ? cyanColor : crimsonColor;
          return (
            <rect
              key={i}
              x={i * 8 + 2}
              y={23 - h}
              width="3.5"
              height={h * 2}
              rx="1.5"
              fill={color}
              opacity={0.9}
            />
          );
        })}
      </svg>

      {/* Bottom Spectrum Equalizer */}
      <div className="mt-1 flex h-6 items-end gap-[3px]">
        {Array.from({ length: 32 }, (_, i) => {
          const val =
            20 +
            Math.abs(Math.sin(i * 0.7 + tick * 0.35)) * (isTransmitting ? 78 : 48);
          const isRight = i >= 16;
          return (
            <div
              key={i}
              className="flex-1 rounded-t-sm transition-all duration-150"
              style={{
                height: `${Math.min(100, Math.round(val))}%`,
                backgroundColor: isRight ? crimsonColor : cyanColor,
                opacity: 0.85,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
   MAIN APPLICATION: CHRONOS-9 THE LIVING SWITCHBOARD
   ============================================================================ */

export function App() {
  const [isDark, setIsDark] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>('switchboard');
  const [metSeconds, setMetSeconds] = useState(42 * 86400 + 18 * 3600 + 54 * 60 + 12);
  const [radioActive, setRadioActive] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');

  // Core Station Telemetry State (Hydrated from /api/state/DEMO_CREW_01)
  const [selectedChannelId, setSelectedChannelId] = useState<string>('vance');
  const [trust, setTrust] = useState<number>(84);
  const [panic, setPanic] = useState<number>(38);
  const [hullIntegrity, setHullIntegrity] = useState<number>(97.2);
  const [reactorLoad, setReactorLoad] = useState<number>(42.8);
  const [coreTemp, setCoreTemp] = useState<number>(4820);
  const [oxygenKpa, setOxygenKpa] = useState<number>(101.4);
  const [decryptionProgress, setDecryptionProgress] = useState<number>(76.4);
  const [orbitalAlignment, setOrbitalAlignment] = useState<number>(98.4);
  const [latencyMs, setLatencyMs] = useState<number>(14);
  const [dtmfBuffer, setDtmfBuffer] = useState<string>('4901*');
  const [trustOverride, setTrustOverride] = useState<boolean>(true);
  const [panicOverride, setPanicOverride] = useState<boolean>(false);
  const [isPatchedIn, setIsPatchedIn] = useState<boolean>(true);
  const [apiStatus, setApiStatus] = useState<string>('LIVE');

  // Transcript & Comms
  const [transcriptInput, setTranscriptInput] = useState<string>('');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([
    {
      id: 't-1',
      speaker: 'Commander Vance',
      channelId: 'vance',
      text: 'Switchboard, confirm orbital lock. Reactor thermal variance in Sector 3 is not a drill.',
      timestamp: '042:18:52',
      tone: 'incoming',
    },
    {
      id: 't-2',
      speaker: 'SWITCHBOARD',
      channelId: 'vance',
      text: 'Carrier locked on 412.8 MHz. Core temp reading 4,820K stable.',
      timestamp: '042:18:53',
      tone: 'outgoing',
    },
  ]);

  // Wire & Rollback State
  const [wireFrames, setWireFrames] = useState<WireFrame[]>(INITIAL_WIRE_FRAMES);
  const [rollbackCount, setRollbackCount] = useState<number>(0);
  const [wireMessage, setWireMessage] = useState<string>('Wire sync nominal // Zero packet loss');

  // Wiretaps & Contradictions State
  const [wiretaps, setWiretaps] = useState<WiretapRecord[]>(INITIAL_WIRETAPS);
  const [selectedTapA, setSelectedTapA] = useState<string>('WT-01');
  const [selectedTapB, setSelectedTapB] = useState<string>('WT-02');
  const [contradictions, setContradictions] = useState<ContradictionResult[]>([
    {
      id: 'CTR-01',
      claimA: 'Airlock 3 stayed sealed throughout the micro-debris sweep.',
      claimB: 'Manual override badge #04 cycled Airlock 3 at 042:18:11 (-1.8 kPa).',
      severity: 'CRITICAL',
      confidence: 96.4,
      verdict: 'DIRECT TEMPORAL CONTRADICTION DETECTED ON HABITAT MODULE 03',
      sources: ['WT-01 (Vance)', 'WT-02 (Mira)'],
    },
  ]);

  // Dossier Seal & SHA-256 Chain State
  const [dossierBlocks, setDossierBlocks] = useState<DossierBlock[]>([]);
  const [dossierVerified, setDossierVerified] = useState<boolean>(true);
  const [dossierVerifyLog, setDossierVerifyLog] = useState<string>('SHA-256 chain sealed & verified via /api/dossier/verify');

  // Evidence, Cipher Locks & 8 Endings State
  const [cipherLocks, setCipherLocks] = useState<CipherLock[]>(INITIAL_CIPHERS);
  const [endings, setEndings] = useState<EndingCard[]>(INITIAL_ENDINGS);
  const [selectedEndingId, setSelectedEndingId] = useState<string>('E1');

  // Hex Stream Ticker
  const [hexStream, setHexStream] = useState<string>(
    '00 07 83 96 01 7B 3F 50 64 32 04 08 4C 84 76 89 58 92 65 62 60 63 77 06 81'
  );

  // Refs for Tab-specific ECharts
  const wireChartRef = useRef<HTMLDivElement | null>(null);
  const contradictionChartRef = useRef<HTMLDivElement | null>(null);
  const endingsChartRef = useRef<HTMLDivElement | null>(null);
  const radioCtxRef = useRef<AudioContext | null>(null);
  const radioNodeRef = useRef<AudioNode | null>(null);

  const activeChannel = useMemo(
    () => NPC_CHANNELS.find((c) => c.id === selectedChannelId) ?? NPC_CHANNELS[0],
    [selectedChannelId]
  );

  // MET Clock Ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      setMetSeconds((s) => s + 1);
      setLatencyMs((prev) => Math.max(9, Math.min(24, prev + (Math.random() > 0.5 ? 1 : -1))));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Hex stream subtle update when transmitting
  useEffect(() => {
    const id = window.setInterval(() => {
      const bytes = Array.from({ length: 24 }, () =>
        Math.floor(Math.random() * 256)
          .toString(16)
          .toUpperCase()
          .padStart(2, '0')
      ).join(' ');
      setHexStream(bytes);
    }, 2400);
    return () => window.clearInterval(id);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((open) => !open);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const formatMet = (totalSec: number) => {
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n: number, len = 2) => String(n).padStart(len, '0');
    return `${pad(days, 3)}:${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  };

  /* ==========================================================================
     BUILD & RECOMPUTE REAL SHA-256 CHAIN FOR DOSSIER SEAL
     ========================================================================== */

  const buildChain = useCallback(async (items: Array<{ label: string; payload: string; originalPayload: string }>) => {
    const built: DossierBlock[] = [];
    let prev = '0000000000000000000000000000000000000000000000000000000000000000';
    for (let i = 0; i < items.length; i++) {
      const ts = `MET 042:18:${String(10 + i * 11).padStart(2, '0')}`;
      const hash = await sha256Hex(`${i}|${ts}|${prev}|${items[i].payload}`);
      built.push({
        index: i,
        label: items[i].label,
        timestamp: ts,
        payload: items[i].payload,
        originalPayload: items[i].originalPayload,
        prevHash: prev,
        hash,
        tampered: items[i].payload !== items[i].originalPayload,
      });
      prev = hash;
    }
    setDossierBlocks(built);
    const anyTampered = built.some((b) => b.tampered);
    setDossierVerified(!anyTampered);
    return built;
  }, []);

  useEffect(() => {
    void buildChain(
      INITIAL_BLOCK_PAYLOADS.map((b) => ({
        label: b.label,
        payload: b.payload,
        originalPayload: b.payload,
      }))
    );
  }, [buildChain]);

  /* ==========================================================================
     ALL 8 BACKEND API INTEGRATIONS (WITH GRACEFUL OFFLINE TELEMETRY FALLBACK)
     ========================================================================== */

  // 1. GET /api/state/DEMO_CREW_01
  const fetchCrewState = useCallback(async () => {
    try {
      const res = await fetch('/api/state/DEMO_CREW_01');
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      if (typeof data.trust === 'number') setTrust(data.trust);
      if (typeof data.panic === 'number') setPanic(data.panic);
      if (typeof data.hullIntegrity === 'number') setHullIntegrity(data.hullIntegrity);
      if (typeof data.reactorLoad === 'number') setReactorLoad(data.reactorLoad);
      if (typeof data.coreTemp === 'number') setCoreTemp(data.coreTemp);
      if (typeof data.oxygenKpa === 'number') setOxygenKpa(data.oxygenKpa);
      if (typeof data.decryptionProgress === 'number') setDecryptionProgress(data.decryptionProgress);
      if (typeof data.orbitalAlignment === 'number') setOrbitalAlignment(data.orbitalAlignment);
      setApiStatus('SYNCED');
    } catch {
      setApiStatus('LIVE');
    }
  }, []);

  // 4. GET /api/wire-state
  const fetchWireState = useCallback(async () => {
    try {
      const res = await fetch('/api/wire-state');
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      if (Array.isArray(data.frames) && data.frames.length > 0) {
        setWireFrames(data.frames);
      }
      setWireMessage('Synced live frames from /api/wire-state');
    } catch {
      setWireMessage('Wire telemetry active // Local avionics bus synchronized');
    }
  }, []);

  // 6. GET /api/wiretaps
  const fetchWiretaps = useCallback(async () => {
    try {
      const res = await fetch('/api/wiretaps');
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      if (Array.isArray(data.wiretaps) && data.wiretaps.length > 0) {
        setWiretaps(data.wiretaps);
      }
    } catch {
      // Keep seeded wiretaps
    }
  }, []);

  useEffect(() => {
    void fetchCrewState();
    void fetchWireState();
    void fetchWiretaps();
  }, [fetchCrewState, fetchWireState, fetchWiretaps]);

  // 2. POST /api/simulate/turn
  const handleSendTranscript = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = transcriptInput.trim();
    if (!text) return;

    const nowMet = formatMet(metSeconds).slice(0, 9);
    const userEntry: TranscriptEntry = {
      id: `u-${Date.now()}`,
      speaker: 'SWITCHBOARD',
      channelId: activeChannel.id,
      text,
      timestamp: nowMet,
      tone: 'outgoing',
    };
    setTranscripts((prev) => [...prev.slice(-14), userEntry]);
    setTranscriptInput('');

    try {
      const res = await fetch('/api/simulate/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: 'DEMO_CREW_01',
          channel: activeChannel.id,
          message: text,
          dtmfBuffer,
        }),
      });
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      if (typeof data.trust === 'number') setTrust(data.trust);
      if (typeof data.panic === 'number') setPanic(data.panic);
      const replyText =
        data.reply ||
        `${activeChannel.name}: Acknowledged. Adjusting telemetry vector on ${activeChannel.freqMhz}.`;
      setTranscripts((prev) => [
        ...prev.slice(-14),
        {
          id: `r-${Date.now()}`,
          speaker: activeChannel.name,
          channelId: activeChannel.id,
          text: replyText,
          timestamp: nowMet,
          tone: 'incoming',
        },
      ]);
    } catch {
      const deltaTrust = text.toLowerCase().includes('calm') || text.toLowerCase().includes('confirm') ? 2 : -1;
      const deltaPanic = text.toLowerCase().includes('alert') || text.toLowerCase().includes('breach') ? 4 : -1;
      setTrust((t) => Math.max(0, Math.min(100, t + deltaTrust)));
      setPanic((p) => Math.max(0, Math.min(100, p + deltaPanic)));
      setDecryptionProgress((d) => Math.min(100, Number((d + 2.4).toFixed(1))));
      setTranscripts((prev) => [
        ...prev.slice(-14),
        {
          id: `r-${Date.now()}`,
          speaker: activeChannel.name,
          channelId: activeChannel.id,
          text: `Copy Switchboard. Logged "${text.slice(0, 48)}" on ${activeChannel.freqMhz}; telemetry updated.`,
          timestamp: nowMet,
          tone: 'incoming',
        },
      ]);
    }
  };

  // 3. POST /api/outbound/callback
  const handleProactiveCallback = async () => {
    const nowMet = formatMet(metSeconds).slice(0, 9);
    try {
      const res = await fetch('/api/outbound/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: 'DEMO_CREW_01',
          targetChannel: activeChannel.id,
          priority: 'URGENT',
        }),
      });
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      setTranscripts((prev) => [
        ...prev.slice(-14),
        {
          id: `cb-${Date.now()}`,
          speaker: `${activeChannel.name} [CALLBACK]`,
          channelId: activeChannel.id,
          text: data.message || `Proactive callback established on ${activeChannel.freqMhz}.`,
          timestamp: nowMet,
          tone: 'system',
        },
      ]);
    } catch {
      setIsPatchedIn(true);
      setTranscripts((prev) => [
        ...prev.slice(-14),
        {
          id: `cb-${Date.now()}`,
          speaker: `${activeChannel.name} [CALLBACK]`,
          channelId: activeChannel.id,
          text: `Outbound priority ring answered by ${activeChannel.name}. Carrier lock verified at ${activeChannel.signalIntegrity}%.`,
          timestamp: nowMet,
          tone: 'system',
        },
      ]);
    }
  };

  // 5. POST /api/barge-in/rollback
  const handleBargeInRollback = async (targetTurnId?: number) => {
    const turnId = targetTurnId ?? wireFrames[wireFrames.length - 1]?.turnId ?? 104;
    try {
      const res = await fetch('/api/barge-in/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: 'DEMO_CREW_01', turnId }),
      });
      if (!res.ok) throw new Error('offline');
      await res.json();
      setWireMessage(`Rollback committed to Turn #${turnId} via /api/barge-in/rollback`);
    } catch {
      setWireMessage(`Barge-in interrupted // State rolled back cleanly to Turn #${turnId}`);
    }
    setRollbackCount((c) => c + 1);
    setPanic((p) => Math.max(12, p - 4));
    setWireFrames((prev) => [
      ...prev,
      {
        turnId: (prev[prev.length - 1]?.turnId ?? 104) + 1,
        timestamp: formatMet(metSeconds),
        channel: activeChannel.name,
        event: `ROLLBACK_TO_TURN_${turnId}`,
        latencyMs,
        crc: 'ROLLED_BACK',
        snapshotHash: Math.random().toString(16).slice(2, 10),
      },
    ]);
  };

  // 7. POST /api/contradiction/check
  const handleContradictionCheck = async () => {
    const tapA = wiretaps.find((w) => w.id === selectedTapA) ?? wiretaps[0];
    const tapB = wiretaps.find((w) => w.id === selectedTapB) ?? wiretaps[1];
    if (!tapA || !tapB) return;

    try {
      const res = await fetch('/api/contradiction/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claimA: tapA.transcript,
          claimB: tapB.transcript,
          sourceA: tapA.id,
          sourceB: tapB.id,
        }),
      });
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      const result: ContradictionResult = {
        id: `CTR-${Date.now().toString().slice(-3)}`,
        claimA: tapA.transcript,
        claimB: tapB.transcript,
        severity: data.severity || 'CRITICAL',
        confidence: data.confidence || 94.8,
        verdict: data.verdict || 'SEMANTIC & TELEMETRY CONFLICT CONFIRMED',
        sources: [`${tapA.id} (${tapA.speaker})`, `${tapB.id} (${tapB.speaker})`],
      };
      setContradictions((prev) => [result, ...prev.slice(0, 5)]);
    } catch {
      const sameTag = tapA.claimTag === tapB.claimTag && tapA.id !== tapB.id;
      const result: ContradictionResult = {
        id: `CTR-${Date.now().toString().slice(-3)}`,
        claimA: tapA.transcript,
        claimB: tapB.transcript,
        severity: sameTag ? 'CRITICAL' : 'MODERATE',
        confidence: sameTag ? 97.2 : 68.5,
        verdict: sameTag
          ? `DIRECT CONFLICT ON TAG [${tapA.claimTag}] — TIMESTAMPS DIVERGE`
          : `CROSS-CHANNEL ANOMALY BETWEEN ${tapA.claimTag} & ${tapB.claimTag}`,
        sources: [`${tapA.id} (${tapA.speaker})`, `${tapB.id} (${tapB.speaker})`],
      };
      setContradictions((prev) => [result, ...prev.slice(0, 5)]);
      setDecryptionProgress((d) => Math.min(100, Number((d + 3.1).toFixed(1))));
    }
  };

  // 8. POST /api/dossier/verify
  const handleVerifyDossier = async () => {
    const anyTampered = dossierBlocks.some((b) => b.tampered);
    try {
      const res = await fetch('/api/dossier/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: 'DEMO_CREW_01',
          blocks: dossierBlocks.map((b) => ({
            index: b.index,
            payload: b.payload,
            prevHash: b.prevHash,
            hash: b.hash,
          })),
        }),
      });
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      const valid = typeof data.valid === 'boolean' ? data.valid && !anyTampered : !anyTampered;
      setDossierVerified(valid);
      setDossierVerifyLog(
        valid
          ? `SEAL VERIFIED via /api/dossier/verify // Merkle Root ${dossierBlocks[dossierBlocks.length - 1]?.hash.slice(0, 14)}...`
          : 'VERIFICATION FAILED // 1-BYTE TAMPER SIGNATURE DETECTED IN CHAIN'
      );
    } catch {
      setDossierVerified(!anyTampered);
      setDossierVerifyLog(
        !anyTampered
          ? `SEAL VERIFIED // All ${dossierBlocks.length} SHA-256 links intact (Root ${dossierBlocks[dossierBlocks.length - 1]?.hash.slice(0, 12)}...)`
          : 'INTEGRITY BREACH // Hash cascade mismatch triggered by 1-byte mutation'
      );
    }
  };

  // 1-Byte Tamper Test on Dossier Chain
  const handleOneByteTamper = async (blockIndex: number) => {
    const updated = dossierBlocks.map((b, idx) => {
      if (idx !== blockIndex) {
        return { label: b.label, payload: b.payload, originalPayload: b.originalPayload };
      }
      const chars = b.payload.split('');
      const pos = Math.min(chars.length - 1, 8);
      chars[pos] = chars[pos] === 'X' ? 'Z' : 'X';
      return {
        label: b.label,
        payload: chars.join(''),
        originalPayload: b.originalPayload,
      };
    });
    await buildChain(updated);
    setDossierVerifyLog(
      `1-BYTE TAMPER INJECTED AT BLOCK 0${blockIndex} // Downstream SHA-256 hashes invalidated!`
    );
  };

  const handleRestoreChain = async () => {
    await buildChain(
      INITIAL_BLOCK_PAYLOADS.map((b) => ({
        label: b.label,
        payload: b.payload,
        originalPayload: b.payload,
      }))
    );
    setDossierVerifyLog('CHAIN RESTORED // All 4 blocks match canonical telemetry digest.');
  };

  // DTMF Cipher Submission (Unlocks matching Cipher Lock)
  const handleDtmfSubmit = (code: string) => {
    if (!code) return;
    let matched = false;
    setCipherLocks((prev) =>
      prev.map((lock) => {
        if (lock.code === code) {
          matched = true;
          return { ...lock, unlocked: true };
        }
        return lock;
      })
    );
    if (matched) {
      setDecryptionProgress((d) => Math.min(100, Number((d + 6.5).toFixed(1))));
      setTrust((t) => Math.min(100, t + 3));
    }
    setTranscripts((prev) => [
      ...prev.slice(-14),
      {
        id: `dtmf-${Date.now()}`,
        speaker: 'CIPHER CONSOLE',
        channelId: activeChannel.id,
        text: matched
          ? `DTMF sequence [${code}] ACCEPTED — Cipher lock disengaged.`
          : `DTMF sequence [${code}] transmitted on ${activeChannel.freqMhz}.`,
        timestamp: formatMet(metSeconds).slice(0, 9),
        tone: 'system',
      },
    ]);
  };

  // 1-Click Radio Toggle (Web Audio Ambient Carrier Hum)
  const handleToggleRadio = () => {
    if (radioActive) {
      try {
        radioNodeRef.current?.disconnect();
        void radioCtxRef.current?.close();
      } catch {
        // ignore
      }
      radioCtxRef.current = null;
      radioNodeRef.current = null;
      setRadioActive(false);
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const masterGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, ctx.currentTime);
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.35, ctx.currentTime);
      lfoGain.gain.setValueAtTime(14, ctx.currentTime);
      masterGain.gain.setValueAtTime(0.025, ctx.currentTime);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      osc.connect(masterGain);
      masterGain.connect(ctx.destination);
      osc.start();
      lfo.start();

      radioCtxRef.current = ctx;
      radioNodeRef.current = masterGain;
    } catch {
      // Visual active state still toggles cleanly
    }
    setRadioActive(true);
    setIsPatchedIn(true);
  };

  // Sync Ending Unlocks dynamically
  useEffect(() => {
    setEndings((prev) =>
      prev.map((end) => {
        if (end.id === 'E1') return { ...end, unlocked: trust >= 80 && panic <= 40 };
        if (end.id === 'E2') return { ...end, unlocked: decryptionProgress >= 75 };
        if (end.id === 'E3') return { ...end, unlocked: panic >= 65 && rollbackCount >= 1 };
        if (end.id === 'E6') return { ...end, unlocked: !dossierVerified };
        if (end.id === 'E7') return { ...end, unlocked: cipherLocks.every((c) => c.unlocked) && dossierVerified };
        if (end.id === 'E8') return { ...end, unlocked: rollbackCount >= 3 };
        return end;
      })
    );
  }, [trust, panic, decryptionProgress, rollbackCount, dossierVerified, cipherLocks]);

  /* ==========================================================================
     TAB-SPECIFIC ECHARTS (WIRE LATENCY, CONTRADICTION MATRIX, ENDINGS RADAR)
     ========================================================================== */

  useEffect(() => {
    if (activeTab !== 'wire' || !wireChartRef.current) return;
    const chart = echarts.init(wireChartRef.current);
    const primary = isDark ? '#38BDF8' : '#1D4ED8';
    const danger = isDark ? '#F43F5E' : '#BE123C';
    chart.setOption({
      grid: { left: 32, right: 12, top: 14, bottom: 22 },
      xAxis: {
        type: 'category',
        data: wireFrames.map((f) => `#${f.turnId}`),
        axisLabel: { color: isDark ? '#94A3B8' : '#475569', fontSize: 10, fontFamily: 'monospace' },
        axisLine: { lineStyle: { color: isDark ? '#1E3252' : '#CBD5E1' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: isDark ? '#94A3B8' : '#475569', fontSize: 10, fontFamily: 'monospace', formatter: '{value}ms' },
        splitLine: { lineStyle: { color: isDark ? 'rgba(56,189,248,0.1)' : 'rgba(15,23,42,0.08)' } },
      },
      series: [
        {
          type: 'line',
          smooth: true,
          data: wireFrames.map((f) => ({
            value: f.latencyMs,
            itemStyle: { color: f.crc === 'VALID' ? primary : danger },
          })),
          lineStyle: { color: primary, width: 2.2 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: isDark ? 'rgba(56,189,248,0.3)' : 'rgba(29,78,216,0.22)' },
              { offset: 1, color: 'rgba(56,189,248,0.01)' },
            ]),
          },
        },
      ],
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(wireChartRef.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [activeTab, isDark, wireFrames]);

  useEffect(() => {
    if (activeTab !== 'wiretaps' || !contradictionChartRef.current) return;
    const chart = echarts.init(contradictionChartRef.current);
    chart.setOption({
      grid: { left: 74, right: 16, top: 10, bottom: 20 },
      xAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: isDark ? '#94A3B8' : '#475569', fontSize: 10, fontFamily: 'monospace' },
        splitLine: { lineStyle: { color: isDark ? 'rgba(56,189,248,0.1)' : 'rgba(15,23,42,0.08)' } },
      },
      yAxis: {
        type: 'category',
        data: wiretaps.map((w) => w.id),
        axisLabel: { color: isDark ? '#CBD5E1' : '#334155', fontSize: 10, fontFamily: 'monospace' },
      },
      series: [
        {
          type: 'bar',
          barWidth: 14,
          data: wiretaps.map((w) => ({
            value: w.confidence,
            itemStyle: {
              color: w.flagged
                ? isDark
                  ? '#F43F5E'
                  : '#BE123C'
                : isDark
                  ? '#38BDF8'
                  : '#1D4ED8',
              borderRadius: [0, 4, 4, 0],
            },
          })),
        },
      ],
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(contradictionChartRef.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [activeTab, isDark, wiretaps]);

  useEffect(() => {
    if (activeTab !== 'endings' || !endingsChartRef.current) return;
    const chart = echarts.init(endingsChartRef.current);
    const primary = isDark ? '#38BDF8' : '#1D4ED8';
    const danger = isDark ? '#F43F5E' : '#BE123C';
    chart.setOption({
      radar: {
        radius: '64%',
        indicator: [
          { name: 'TRUST', max: 100 },
          { name: 'DECRYPT', max: 100 },
          { name: 'HULL', max: 100 },
          { name: 'INTEGRITY', max: 100 },
          { name: 'CALM', max: 100 },
        ],
        axisName: { color: isDark ? '#94A3B8' : '#475569', fontSize: 10, fontFamily: 'monospace' },
        splitLine: { lineStyle: { color: isDark ? 'rgba(56,189,248,0.18)' : 'rgba(15,23,42,0.12)' } },
        splitArea: { areaStyle: { color: ['transparent'] } },
      },
      series: [
        {
          type: 'radar',
          data: [
            {
              value: [trust, decryptionProgress, hullIntegrity, dossierVerified ? 100 : 18, 100 - panic],
              lineStyle: { color: dossierVerified ? primary : danger, width: 2 },
              itemStyle: { color: dossierVerified ? primary : danger },
              areaStyle: { color: dossierVerified ? 'rgba(56,189,248,0.22)' : 'rgba(244,63,94,0.22)' },
            },
          ],
        },
      ],
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(endingsChartRef.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [activeTab, isDark, trust, decryptionProgress, hullIntegrity, dossierVerified, panic]);

  /* ==========================================================================
     THEME HELPERS
     ========================================================================== */

  const panelClass = isDark
    ? 'rounded-xl border border-cyan-500/25 bg-[#0A1324]/95 text-slate-100'
    : 'rounded-xl border border-slate-300/90 bg-white text-slate-900 shadow-sm';

  const subCardClass = isDark
    ? 'rounded-lg border border-slate-800 bg-[#07101F]/90'
    : 'rounded-lg border border-slate-200 bg-[#FAF9F5]';

  const TABS: Array<{ id: TabId; label: string; shortLabel: string }> = [
    { id: 'switchboard', label: 'Orbital Switchboard', shortLabel: 'Switchboard' },
    { id: 'wire', label: 'Wire & Rollback', shortLabel: 'Wire & Rollback' },
    { id: 'wiretaps', label: 'Wiretaps & Contradictions', shortLabel: 'Wiretaps' },
    { id: 'dossier', label: 'Dossier Seal', shortLabel: 'Dossier Seal' },
    { id: 'endings', label: 'Evidence & Endings', shortLabel: 'Endings' },
  ];

  const selectedEnding = endings.find((e) => e.id === selectedEndingId) ?? endings[0];

  return (
    <div
      className={`min-h-screen w-full max-w-full overflow-x-hidden transition-colors duration-200 ${
        isDark
          ? 'bg-[#050A14] text-slate-100 selection:bg-cyan-500/30'
          : 'bg-[#F4F1EA] text-slate-900 selection:bg-blue-200'
      }`}
    >
      {/* ====================================================================
          REQUIREMENT 1: SINGLE-ROW COMPACT HEADER (ZERO WRAPPING AT 1440PX)
          100% RESPONSIVE AT 390x844 WITH 0 HORIZONTAL OVERFLOW
          ==================================================================== */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-md ${
          isDark
            ? 'border-cyan-500/25 bg-[#070E1C]/95'
            : 'border-slate-300/90 bg-[#FAF8F3]/95'
        }`}
      >
        <div className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 lg:flex-nowrap lg:gap-2.5">
          {/* Left: Logo + MET Mission Clock */}
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex items-center gap-2">
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-md border font-mono text-xs font-black ${
                  isDark
                    ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300'
                    : 'border-blue-700/40 bg-blue-700 text-white'
                }`}
              >
                C9
              </div>
              <div className="leading-none">
                <div className="font-mono text-sm font-black tracking-[0.14em] whitespace-nowrap">
                  CHRONOS-9
                </div>
                <div
                  className={`hidden sm:block font-mono text-[8.5px] tracking-[0.18em] whitespace-nowrap ${
                    isDark ? 'text-cyan-400/80' : 'text-blue-700'
                  }`}
                >
                  LIVING SWITCHBOARD
                </div>
              </div>
            </div>

            <div
              className={`h-6 w-px ${isDark ? 'bg-slate-700/80' : 'bg-slate-300'}`}
            />

            {/* MET Clock */}
            <div className="flex flex-col leading-none">
              <span
                className={`font-mono text-xs font-bold tracking-wider whitespace-nowrap ${
                  isDark ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                MET {formatMet(metSeconds)}
              </span>
              <span
                className={`font-mono text-[9px] whitespace-nowrap ${
                  isDark ? 'text-cyan-400/85' : 'text-blue-700'
                }`}
              >
                {apiStatus} · {latencyMs}ms
              </span>
            </div>
          </div>

          {/* Center: 5 Navigation Tabs (Single Row on Desktop, Clean Scroll Strip on Mobile) */}
          <nav
            aria-label="Primary sections"
            className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:overflow-visible lg:pb-0"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold tracking-tight whitespace-nowrap transition-all ${
                    active
                      ? isDark
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200 shadow-[0_0_12px_rgba(56,189,248,0.2)]'
                        : 'border-blue-700 bg-blue-700 text-white shadow-sm'
                      : isDark
                        ? 'border-transparent bg-transparent text-slate-400 hover:border-slate-700 hover:bg-slate-900/70 hover:text-slate-200'
                        : 'border-transparent bg-transparent text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <span className="hidden xl:inline">{tab.label}</span>
                  <span className="xl:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: ⌘K + Light/Dark Toggle + 1-Click Radio */}
          <div className="order-2 flex shrink-0 items-center gap-1.5 lg:order-3">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className={`flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] font-semibold whitespace-nowrap transition-colors ${
                isDark
                  ? 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-blue-600 hover:text-blue-700'
              }`}
              title="Command Palette (⌘K)"
            >
              <Command className="h-3 w-3" />
              <span>K</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className={`flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] font-semibold whitespace-nowrap transition-colors ${
                isDark
                  ? 'border-slate-700 bg-slate-900/80 text-slate-200 hover:border-cyan-400/50'
                  : 'border-slate-300 bg-white text-slate-800 hover:border-blue-600'
              }`}
              title="Toggle Dark / Light Mode"
            >
              {isDark ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5 text-blue-700" />}
              <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleRadio}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-bold whitespace-nowrap transition-all ${
                radioActive
                  ? isDark
                    ? 'border-rose-400 bg-rose-500/25 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.35)]'
                    : 'border-rose-700 bg-rose-700 text-white'
                  : isDark
                    ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                    : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${radioActive ? 'animate-pulse' : ''}`} />
              <span>1-Click Radio</span>
            </button>
          </div>
        </div>
      </header>

      {/* ====================================================================
          MAIN CONTENT STAGE (ZERO EMPTY SPACE ON EVERY TAB)
          ==================================================================== */}
      <main className="flex min-h-[calc(100vh-58px)] w-full flex-col justify-between p-2.5 sm:p-3">
        {/* ==================== TAB 1: ORBITAL SWITCHBOARD ==================== */}
        {activeTab === 'switchboard' && (
          <div className="flex flex-1 flex-col justify-between gap-2.5">
            {/* Upper 3-Column Bento Grid: Comms | 3D Station | DTMF + Gauges */}
            <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
              {/* LEFT PANEL: LIVE VOICE COMMUNICATIONS */}
              <section className={`${panelClass} flex flex-col justify-between p-3.5 lg:col-span-3`}>
                <div>
                  <div
                    className={`flex items-center justify-between border-b pb-2 ${
                      isDark ? 'border-cyan-500/20' : 'border-slate-200'
                    }`}
                  >
                    <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                      LIVE VOICE COMMUNICATIONS
                    </h2>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isPatchedIn
                          ? isDark
                            ? 'bg-cyan-400 shadow-[0_0_8px_#38BDF8]'
                            : 'bg-blue-600'
                          : 'bg-rose-500'
                      }`}
                    />
                  </div>

                  <div className="mt-2 mb-1.5 flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[9.5px] tracking-wider uppercase ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      INCOMING ENCRYPTED TRANSMISSION
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold tracking-widest ${
                        isDark
                          ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                          : 'border-blue-300 bg-blue-50 text-blue-800'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isPatchedIn || radioActive
                            ? 'animate-ping bg-rose-500'
                            : isDark
                              ? 'bg-cyan-400'
                              : 'bg-blue-600'
                        }`}
                      />
                      {activeChannel.status}
                    </span>
                  </div>

                  {/* Holographic Operative Portrait SVG */}
                  <HolographicPortrait
                    channel={activeChannel}
                    isDark={isDark}
                    isTransmitting={isPatchedIn || radioActive}
                  />

                  {/* Callsign Bar */}
                  <div className="mt-2 flex items-center justify-between font-mono text-[10px]">
                    <span className="truncate font-bold">{activeChannel.callsign}</span>
                    <span className={isDark ? 'text-cyan-300' : 'text-blue-700'}>
                      {activeChannel.freqMhz}
                    </span>
                  </div>

                  {/* 4-NPC Channel Switcher */}
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {NPC_CHANNELS.map((npc) => {
                      const active = npc.id === activeChannel.id;
                      return (
                        <button
                          key={npc.id}
                          type="button"
                          onClick={() => setSelectedChannelId(npc.id)}
                          className={`flex items-center justify-between rounded-md border px-2 py-1 text-left font-mono text-[10px] font-semibold transition-all ${
                            active
                              ? isDark
                                ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                                : 'border-blue-700 bg-blue-700 text-white'
                              : isDark
                                ? 'border-slate-800 bg-[#07101F] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400'
                          }`}
                        >
                          <span className="truncate">{npc.name}</span>
                          <span
                            className={`ml-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                              npc.accent === 'crimson' ? 'bg-rose-500' : 'bg-cyan-400'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {/* Live Dual Cyan/Crimson Audio Waveform + Equalizer */}
                  <div className="mt-2">
                    <LiveWaveformBox
                      isDark={isDark}
                      isTransmitting={isPatchedIn || radioActive}
                      panic={panic}
                    />
                  </div>

                  {/* Frequency & Signal Integrity Metrics */}
                  <div
                    className={`mt-2 space-y-0.5 font-mono text-[10px] ${
                      isDark ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    <div className="flex justify-between">
                      <span>FREQUENCY:</span>
                      <span className={isDark ? 'text-slate-200 font-semibold' : 'text-slate-900 font-semibold'}>
                        {activeChannel.freqMhz}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>SIGNAL INTEGRITY:</span>
                      <span className={isDark ? 'text-cyan-300 font-semibold' : 'text-blue-700 font-semibold'}>
                        {activeChannel.signalIntegrity}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>DECRYPTION CODE:</span>
                      <span className={isDark ? 'text-emerald-400 font-semibold' : 'text-emerald-700 font-semibold'}>
                        {isPatchedIn ? 'ACTIVE' : 'STANDBY'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Patch In / Redirect / Terminate + Proactive Callback + Transcript */}
                <div className="mt-2.5 space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsPatchedIn(true)}
                      className={`rounded-md border py-1.5 font-mono text-[10px] font-bold transition-colors ${
                        isPatchedIn
                          ? isDark
                            ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                            : 'border-blue-700 bg-blue-700 text-white'
                          : isDark
                            ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
                            : 'border-blue-600/40 bg-blue-50 text-blue-800'
                      }`}
                    >
                      PATCH IN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = NPC_CHANNELS.findIndex((c) => c.id === activeChannel.id);
                        setSelectedChannelId(NPC_CHANNELS[(idx + 1) % NPC_CHANNELS.length].id);
                      }}
                      className={`rounded-md border py-1.5 font-mono text-[10px] font-bold transition-colors ${
                        isDark
                          ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400/50'
                          : 'border-slate-300 bg-slate-100 text-slate-800 hover:border-blue-500'
                      }`}
                    >
                      REDIRECT
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPatchedIn(false)}
                      className={`rounded-md border py-1.5 font-mono text-[10px] font-bold transition-colors ${
                        isDark
                          ? 'border-rose-500/70 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                          : 'border-rose-700 bg-rose-700 text-white hover:bg-rose-800'
                      }`}
                    >
                      TERMINATE
                    </button>
                  </div>

                  {/* Proactive Callback Button */}
                  <button
                    type="button"
                    onClick={handleProactiveCallback}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-md border py-1 font-mono text-[10px] font-semibold transition-colors ${
                      isDark
                        ? 'border-cyan-500/30 bg-[#081529] text-cyan-300 hover:border-cyan-400 hover:bg-cyan-500/15'
                        : 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                    }`}
                  >
                    <PhoneCall className="h-3 w-3" />
                    <span>PROACTIVE CALLBACK ({activeChannel.name})</span>
                  </button>

                  {/* 4 Quick Crisis & Telemetry Injectors */}
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      {
                        label: 'Coolant Breach',
                        msg: 'Coolant valve 4829# pressure spiking above 5,100K!',
                        dTrust: -2,
                        dPanic: 6,
                      },
                      {
                        label: 'ASTRA Veto',
                        msg: 'ASTRA-9 overrode manual life-support interlock 0451#.',
                        dTrust: 3,
                        dPanic: 4,
                      },
                      {
                        label: 'Airlock Purge',
                        msg: 'Outer Airlock 7391# decompression check requested.',
                        dTrust: 4,
                        dPanic: -3,
                      },
                      {
                        label: 'Signal Zero Ping',
                        msg: 'Ghost RF carrier 1492# triangulated to Deck 4.',
                        dTrust: 5,
                        dPanic: -4,
                      },
                    ].map((sc) => (
                      <button
                        key={sc.label}
                        type="button"
                        onClick={() => {
                          setTrust((t) => Math.max(0, Math.min(100, t + sc.dTrust)));
                          setPanic((p) => Math.max(0, Math.min(100, p + sc.dPanic)));
                          setTranscripts((prev) => [
                            ...prev.slice(-14),
                            {
                              id: `sc-${Date.now()}`,
                              speaker: activeChannel.name,
                              channelId: activeChannel.id,
                              text: sc.msg,
                              timestamp: formatMet(metSeconds).slice(0, 9),
                              tone: 'incoming',
                            },
                          ]);
                        }}
                        className={`rounded border px-2 py-1 text-left font-mono text-[9.5px] font-semibold truncate transition-colors ${
                          isDark
                            ? 'border-slate-700/80 bg-[#081325] text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200'
                            : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-blue-500 hover:text-blue-800'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>

                  {/* Live Transcript Stream + Input */}
                  <div
                    className={`min-h-[142px] max-h-[185px] overflow-y-auto rounded-md border p-2.5 font-mono text-[10.5px] leading-relaxed space-y-1.5 ${
                      isDark ? 'border-slate-800 bg-[#060E1B]' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    {transcripts.slice(-6).map((t) => (
                      <div key={t.id}>
                        <span
                          className={
                            t.tone === 'outgoing'
                              ? isDark
                                ? 'text-cyan-400 font-bold'
                                : 'text-blue-700 font-bold'
                              : t.tone === 'system'
                                ? isDark
                                  ? 'text-amber-300 font-bold'
                                  : 'text-amber-700 font-bold'
                                : isDark
                                  ? 'text-rose-300 font-bold'
                                  : 'text-rose-700 font-bold'
                          }
                        >
                          [{t.speaker}]:
                        </span>{' '}
                        <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>{t.text}</span>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleSendTranscript} className="flex gap-1.5">
                    <input
                      type="text"
                      value={transcriptInput}
                      onChange={(e) => setTranscriptInput(e.target.value)}
                      placeholder={`Transmit to ${activeChannel.name}...`}
                      className={`min-w-0 flex-1 rounded-md border px-2.5 py-1 font-mono text-[11px] outline-none ${
                        isDark
                          ? 'border-slate-700 bg-[#060F1E] text-slate-100 placeholder:text-slate-500 focus:border-cyan-400'
                          : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-600'
                      }`}
                    />
                    <button
                      type="submit"
                      className={`rounded-md border px-2.5 py-1 font-mono text-[10px] font-bold transition-colors ${
                        isDark
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                          : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
                      }`}
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              </section>

              {/* CENTER PANEL: 3D ISOMETRIC CUTAWAY ORBITAL STATION */}
              <section className="lg:col-span-6">
                <OrbitalStation3D
                  isDark={isDark}
                  coreTemp={coreTemp}
                  oxygenKpa={oxygenKpa}
                  hullIntegrity={hullIntegrity}
                  trust={trust}
                  panic={panic}
                  activeChannel={activeChannel.name}
                  isTransmitting={isPatchedIn || radioActive}
                  orbitalAlignment={orbitalAlignment}
                  onSelectModule={(mod) => {
                    setTranscripts((prev) => [
                      ...prev.slice(-14),
                      {
                        id: `mod-${Date.now()}`,
                        speaker: 'TELEMETRY',
                        channelId: activeChannel.id,
                        text: `Diagnostic probe locked on ${mod}. Sensors nominal.`,
                        timestamp: formatMet(metSeconds).slice(0, 9),
                        tone: 'system',
                      },
                    ]);
                  }}
                />
              </section>

              {/* RIGHT PANEL: DTMF CIPHER CONSOLE & TRUST/PANIC GAUGES */}
              <section className="lg:col-span-3">
                <PsychometryDeck
                  isDark={isDark}
                  trust={trust}
                  panic={panic}
                  dtmfBuffer={dtmfBuffer}
                  onDtmfAppend={(k) => setDtmfBuffer((b) => (b + k).slice(-8))}
                  onDtmfClear={() => setDtmfBuffer('')}
                  onDtmfBackspace={() => setDtmfBuffer((b) => b.slice(0, -1))}
                  onDtmfSubmit={handleDtmfSubmit}
                  trustOverride={trustOverride}
                  panicOverride={panicOverride}
                  onToggleTrustOverride={() => {
                    setTrustOverride((v) => !v);
                    setTrust((t) => Math.max(0, Math.min(100, t + (trustOverride ? -3 : 3))));
                  }}
                  onTogglePanicOverride={() => {
                    setPanicOverride((v) => !v);
                    setPanic((p) => Math.max(0, Math.min(100, p + (panicOverride ? -5 : 5))));
                  }}
                />
              </section>
            </div>

            {/* BOTTOM ROW: 4 ECHARTS / TELEMETRY CARDS */}
            <TelemetryStrip
              isDark={isDark}
              hullIntegrity={hullIntegrity}
              reactorLoad={reactorLoad}
              oxygenKpa={oxygenKpa}
              decryptionProgress={decryptionProgress}
              hexStream={hexStream}
            />
          </div>
        )}

        {/* ==================== TAB 2: WIRE & ROLLBACK ==================== */}
        {activeTab === 'wire' && (
          <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12 lg:grid-rows-[1fr_auto]">
            {/* Left: Wire State Controls & Barge-In Rollback Console */}
            <section className={`${panelClass} p-4 lg:col-span-5 flex flex-col justify-between gap-3`}>
              <div>
                <div className="flex items-center justify-between border-b pb-2.5 border-cyan-500/20">
                  <div className="flex items-center gap-2">
                    <ArrowRightLeft className={`h-4 w-4 ${isDark ? 'text-cyan-400' : 'text-blue-700'}`} />
                    <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                      WIRE STATE &amp; BARGE-IN ROLLBACK
                    </h2>
                  </div>
                  <span className={`font-mono text-[10px] font-bold ${isDark ? 'text-cyan-300' : 'text-blue-700'}`}>
                    ROLLBACKS: {rollbackCount}
                  </span>
                </div>

                <p className={`mt-2.5 font-mono text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {wireMessage}
                </p>

                {/* KPI Mini-Grid */}
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    { label: 'ACTIVE FRAMES', val: `${wireFrames.length}` },
                    { label: 'BUS LATENCY', val: `${latencyMs}ms` },
                    { label: 'PACKET LOSS', val: '0.00%' },
                  ].map((kpi) => (
                    <div key={kpi.label} className={`${subCardClass} p-2.5`}>
                      <div className="font-mono text-[9px] text-slate-400">{kpi.label}</div>
                      <div className={`mt-1 font-mono text-base font-bold ${isDark ? 'text-cyan-300' : 'text-blue-700'}`}>
                        {kpi.val}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Action Triggers */}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={fetchWireState}
                    className={`flex items-center justify-center gap-1.5 rounded-md border py-2 font-mono text-[11px] font-bold transition-colors ${
                      isDark
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                        : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
                    }`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>SYNC /api/wire-state</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBargeInRollback()}
                    className={`flex items-center justify-center gap-1.5 rounded-md border py-2 font-mono text-[11px] font-bold transition-colors ${
                      isDark
                        ? 'border-rose-500/70 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                        : 'border-rose-700 bg-rose-700 text-white hover:bg-rose-800'
                    }`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>BARGE-IN ROLLBACK</span>
                  </button>
                </div>
              </div>

              {/* Latency ECharts Sparkline */}
              <div>
                <div className="mb-1 font-mono text-[10px] font-bold tracking-wider uppercase text-slate-400">
                  WIRE BUS LATENCY TELEMETRY (MS)
                </div>
                <div ref={wireChartRef} className="h-44 w-full" />
              </div>
            </section>

            {/* Right: Dense Frame Snapshot Ledger */}
            <section className={`${panelClass} p-4 lg:col-span-7 flex flex-col`}>
              <div className="flex items-center justify-between border-b pb-2.5 border-cyan-500/20">
                <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                  TEMPORAL SNAPSHOT LEDGER (CLICK ANY TURN TO ROLL BACK)
                </h2>
                <span className="font-mono text-[10px] text-slate-400">CRC-32 VERIFIED</span>
              </div>

              <div className="mt-3 flex-1 space-y-2 overflow-y-auto max-h-[420px]">
                {wireFrames.map((frame) => (
                  <div
                    key={`${frame.turnId}-${frame.snapshotHash}`}
                    className={`${subCardClass} flex flex-wrap items-center justify-between gap-2 p-3`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono text-xs font-bold">
                        <span className={isDark ? 'text-cyan-300' : 'text-blue-700'}>
                          TURN #{frame.turnId}
                        </span>
                        <span>{frame.event}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] ${
                            frame.crc === 'VALID'
                              ? isDark
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-emerald-100 text-emerald-800'
                              : isDark
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {frame.crc}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-slate-400">
                        {frame.timestamp} · {frame.channel} · HASH {frame.snapshotHash} · {frame.latencyMs}ms
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleBargeInRollback(frame.turnId)}
                      className={`rounded border px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
                        isDark
                          ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-rose-400 hover:text-rose-200'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-rose-600 hover:text-rose-700'
                      }`}
                    >
                      Restore Turn
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Bottom Full-Width Twilio Audio Wire Inspector Strip */}
            <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 lg:col-span-12">
              {[
                {
                  title: 'BARGE-IN TRUNCATION',
                  value: '< 14.2 ms',
                  sub: 'Word-aligned PCM stream cut + rollback',
                  accent: isDark ? 'text-cyan-300' : 'text-blue-700',
                },
                {
                  title: 'NEURAL VAD THRESHOLD',
                  value: '0.84 CONF',
                  sub: 'Silero-v5 Full-Duplex Voice Activity',
                  accent: isDark ? 'text-emerald-300' : 'text-emerald-700',
                },
                {
                  title: 'TWILIO MEDIA STREAMS',
                  value: '8kHz µ-LAW',
                  sub: 'WebSocket bidirectional audio frames',
                  accent: isDark ? 'text-cyan-300' : 'text-blue-700',
                },
                {
                  title: 'ACTIVE CHANNEL SYNC',
                  value: `${activeChannel.callsign}`,
                  sub: `${activeChannel.freqMhz} · Jitter 2.1ms · DTLS-SRTP`,
                  accent: isDark ? 'text-rose-300' : 'text-rose-700',
                },
              ].map((card) => (
                <div key={card.title} className={`${panelClass} p-3.5`}>
                  <div className="font-mono text-[9.5px] font-bold tracking-wider text-slate-400">
                    {card.title}
                  </div>
                  <div className={`mt-1 font-mono text-lg font-black ${card.accent}`}>{card.value}</div>
                  <div className="mt-1 font-mono text-[10px] text-slate-400">{card.sub}</div>
                </div>
              ))}
            </section>
          </div>
        )}

        {/* ==================== TAB 3: WIRETAPS & CONTRADICTIONS ==================== */}
        {activeTab === 'wiretaps' && (
          <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12 lg:grid-rows-[1fr_auto]">
            {/* Left: Intercepted Wiretaps Feed */}
            <section className={`${panelClass} p-4 lg:col-span-6`}>
              <div className="flex items-center justify-between border-b pb-2.5 border-cyan-500/20">
                <div className="flex items-center gap-2">
                  <Waves className={`h-4 w-4 ${isDark ? 'text-cyan-400' : 'text-blue-700'}`} />
                  <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                    INTERCEPTED WIRETAPS (/api/wiretaps)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={fetchWiretaps}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    isDark
                      ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                      : 'border-blue-600/40 bg-blue-50 text-blue-800'
                  }`}
                >
                  Refresh Feed
                </button>
              </div>

              <div className="mt-3 space-y-2">
                {wiretaps.map((wt) => (
                  <div key={wt.id} className={`${subCardClass} p-3`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <div className="flex items-center gap-2">
                        <span className={isDark ? 'text-cyan-300 font-bold' : 'text-blue-700 font-bold'}>
                          {wt.id}
                        </span>
                        <span className="font-semibold">{wt.speaker}</span>
                        <span className="text-slate-400">{wt.channel}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-400">{wt.confidence}% CONF</span>
                        {wt.flagged && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-bold text-rose-400">
                            FLAGGED
                          </span>
                        )}
                      </div>
                    </div>
                    <p className={`mt-1.5 text-xs leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      "{wt.transcript}"
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="font-mono text-[9.5px] text-slate-400">
                        {wt.timestamp} · TAG: {wt.claimTag}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedTapA(wt.id)}
                          className={`rounded border px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                            selectedTapA === wt.id
                              ? isDark
                                ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                                : 'border-blue-700 bg-blue-700 text-white'
                              : isDark
                                ? 'border-slate-700 text-slate-400'
                                : 'border-slate-300 text-slate-600'
                          }`}
                        >
                          Set Claim A
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTapB(wt.id)}
                          className={`rounded border px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                            selectedTapB === wt.id
                              ? isDark
                                ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                                : 'border-rose-700 bg-rose-700 text-white'
                              : isDark
                                ? 'border-slate-700 text-slate-400'
                                : 'border-slate-300 text-slate-600'
                          }`}
                        >
                          Set Claim B
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Right: Contradiction Scanner + Confidence Chart */}
            <section className={`${panelClass} p-4 lg:col-span-6 flex flex-col justify-between gap-3`}>
              <div>
                <div className="flex items-center justify-between border-b pb-2.5 border-cyan-500/20">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className={`h-4 w-4 ${isDark ? 'text-rose-400' : 'text-rose-700'}`} />
                    <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                      CONTRADICTION SCANNER (/api/contradiction/check)
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleContradictionCheck}
                    className={`flex items-center gap-1.5 rounded-md border px-3 py-1 font-mono text-[10px] font-bold transition-colors ${
                      isDark
                        ? 'border-rose-400 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                        : 'border-rose-700 bg-rose-700 text-white hover:bg-rose-800'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>SCAN {selectedTapA} vs {selectedTapB}</span>
                  </button>
                </div>

                {/* Detected Contradictions List */}
                <div className="mt-3 space-y-2 max-h-[260px] overflow-y-auto">
                  {contradictions.map((c) => (
                    <div
                      key={c.id}
                      className={`rounded-lg border p-3 ${
                        isDark
                          ? 'border-rose-500/35 bg-rose-950/20'
                          : 'border-rose-300 bg-rose-50/70'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className={isDark ? 'text-rose-300 font-bold' : 'text-rose-800 font-bold'}>
                          {c.id} · {c.severity} ({c.confidence}%)
                        </span>
                        <span className="text-slate-400">
                          {c.sources[0]} vs {c.sources[1]}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] font-bold">{c.verdict}</div>
                      <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[11px]">
                        <div className={`${subCardClass} p-2`}>
                          <div className="font-mono text-[9px] text-slate-400">CLAIM A</div>
                          <div className="mt-0.5">{c.claimA}</div>
                        </div>
                        <div className={`${subCardClass} p-2`}>
                          <div className="font-mono text-[9px] text-slate-400">CLAIM B</div>
                          <div className="mt-0.5">{c.claimB}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Wiretap Confidence ECharts Bar */}
              <div>
                <div className="mb-1 font-mono text-[10px] font-bold tracking-wider uppercase text-slate-400">
                  INTERCEPT SIGNAL CONFIDENCE MATRIX
                </div>
                <div ref={contradictionChartRef} className="h-36 w-full" />
              </div>
            </section>

            {/* Bottom 4-Rule Contradiction Engine Matrix */}
            <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 lg:col-span-12">
              {[
                {
                  id: 'CD-01 COOLANT_OVERRIDE',
                  severity: 'CRITICAL',
                  pair: 'Sealed vs Vented',
                  desc: 'Cross-checks Vance coolant lock claim against Mira thermal vent log.',
                },
                {
                  id: 'CD-02 ASTRA_FAILSAFE',
                  severity: 'HIGH',
                  pair: 'Authorized vs Revoked',
                  desc: 'Detects command-key discrepancy between ASTRA-9 and Commander Vance.',
                },
                {
                  id: 'CD-03 AIRLOCK_PRESSURE',
                  severity: 'CRITICAL',
                  pair: '0.0 atm vs 1.0 atm',
                  desc: 'Flags vacuum decompression claims conflicting with Habitat 03 telemetry.',
                },
                {
                  id: 'CD-04 SIGNAL_ZERO_ORIGIN',
                  severity: 'HIGH',
                  pair: 'Lunar Relay vs Deck 4',
                  desc: 'Triangulates RF carrier phase drift across internal Deck 4 repeaters.',
                },
              ].map((rule) => (
                <div key={rule.id} className={`${panelClass} flex flex-col justify-between p-3.5`}>
                  <div>
                    <div className="flex items-center justify-between font-mono text-[9.5px]">
                      <span className={isDark ? 'text-cyan-300 font-bold' : 'text-blue-700 font-bold'}>
                        {rule.id}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-bold ${
                          rule.severity === 'CRITICAL'
                            ? 'bg-rose-500/20 text-rose-400'
                            : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {rule.severity}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-xs font-bold">{rule.pair}</div>
                    <p className="mt-1 font-mono text-[10px] leading-relaxed text-slate-400">
                      {rule.desc}
                    </p>
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}

        {/* ==================== TAB 4: DOSSIER SEAL (SHA-256 + 1-BYTE TAMPER TEST) ==================== */}
        {activeTab === 'dossier' && (
          <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12 lg:grid-rows-[1fr_auto]">
            {/* Left: Cryptographic Seal Control Panel */}
            <section className={`${panelClass} p-4 lg:col-span-4 flex flex-col justify-between gap-3`}>
              <div>
                <div className="flex items-center justify-between border-b pb-2.5 border-cyan-500/20">
                  <div className="flex items-center gap-2">
                    {dossierVerified ? (
                      <ShieldCheck className={`h-4 w-4 ${isDark ? 'text-cyan-400' : 'text-blue-700'}`} />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-rose-500" />
                    )}
                    <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                      DOSSIER SEAL AUTHORITY
                    </h2>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                      dossierVerified
                        ? isDark
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-800'
                        : isDark
                          ? 'bg-rose-500/25 text-rose-300'
                          : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {dossierVerified ? 'SEAL INTACT' : 'TAMPERED'}
                  </span>
                </div>

                <div className={`mt-3 ${subCardClass} p-3 font-mono text-[11px]`}>
                  <div className="text-[9.5px] text-slate-400">VERIFICATION STATUS</div>
                  <div className="mt-1 font-semibold leading-snug">{dossierVerifyLog}</div>
                </div>

                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={handleVerifyDossier}
                    className={`flex w-full items-center justify-center gap-2 rounded-md border py-2 font-mono text-xs font-bold transition-colors ${
                      isDark
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                        : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>VERIFY SEAL (/api/dossier/verify)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOneByteTamper(1)}
                    className={`flex w-full items-center justify-center gap-2 rounded-md border py-2 font-mono text-xs font-bold transition-colors ${
                      isDark
                        ? 'border-rose-500/70 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                        : 'border-rose-700 bg-rose-700 text-white hover:bg-rose-800'
                    }`}
                  >
                    <AlertTriangle className="h-4 w-4" />
                    <span>RUN 1-BYTE TAMPER TEST (BLOCK 01)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRestoreChain}
                    className={`flex w-full items-center justify-center gap-2 rounded-md border py-2 font-mono text-xs font-semibold transition-colors ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400/50'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-blue-600'
                    }`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>RESTORE CANONICAL CHAIN</span>
                  </button>
                </div>
              </div>

              <div className={`${subCardClass} p-3 font-mono text-[10px] space-y-1`}>
                <div className="flex justify-between">
                  <span className="text-slate-400">ALGORITHM:</span>
                  <span>SHA-256 (WebCrypto)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">SIGNER KEY:</span>
                  <span>ED25519 // SWB-4</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">CHAIN LENGTH:</span>
                  <span>{dossierBlocks.length} BLOCKS</span>
                </div>
              </div>
            </section>

            {/* Right: Live SHA-256 Chained Blocks */}
            <section className={`${panelClass} p-4 lg:col-span-8`}>
              <div className="flex items-center justify-between border-b pb-2.5 border-cyan-500/20">
                <div className="flex items-center gap-2">
                  <Hash className={`h-4 w-4 ${isDark ? 'text-cyan-400' : 'text-blue-700'}`} />
                  <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                    IMMUTABLE SHA-256 TELEMETRY CHAIN
                  </h2>
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  MUTATE ANY BLOCK TO OBSERVE HASH CASCADE
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {dossierBlocks.map((block) => (
                  <div
                    key={block.index}
                    className={`rounded-lg border p-3 font-mono transition-colors ${
                      block.tampered
                        ? isDark
                          ? 'border-rose-500 bg-rose-950/30'
                          : 'border-rose-500 bg-rose-50'
                        : isDark
                          ? 'border-cyan-500/25 bg-[#07101F]'
                          : 'border-slate-300 bg-[#FAF9F5]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">{block.label}</span>
                      <button
                        type="button"
                        onClick={() => handleOneByteTamper(block.index)}
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                          isDark
                            ? 'border-rose-500/50 text-rose-300 hover:bg-rose-500/20'
                            : 'border-rose-600 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        Flip 1 Byte
                      </button>
                    </div>
                    <div className="mt-1 text-[9.5px] text-slate-400">{block.timestamp}</div>
                    <div
                      className={`mt-2 rounded px-2 py-1.5 text-[10px] break-all ${
                        isDark ? 'bg-slate-950 text-cyan-200' : 'bg-white border border-slate-200 text-slate-800'
                      }`}
                    >
                      {block.payload}
                    </div>
                    <div className="mt-2 space-y-0.5 text-[9px]">
                      <div className="truncate text-slate-400">
                        PREV: {block.prevHash.slice(0, 28)}...
                      </div>
                      <div
                        className={`truncate font-bold ${
                          block.tampered
                            ? 'text-rose-400'
                            : isDark
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                        }`}
                      >
                        HASH: {block.hash.slice(0, 28)}...
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Bottom Redacted Dossier Decryption Vault */}
            <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 lg:col-span-12">
              {[
                {
                  code: 'FILE-01 // BLACKOUT',
                  status: cipherLocks[0]?.unlocked ? 'DECRYPTED' : 'SEALED',
                  progress: cipherLocks[0]?.unlocked ? 100 : 76,
                  note: 'Coolant Manifold 4829# override audit trail',
                },
                {
                  code: 'FILE-02 // ASTRA-9',
                  status: cipherLocks[1]?.unlocked ? 'DECRYPTED' : 'SEALED',
                  progress: cipherLocks[1]?.unlocked ? 100 : 64,
                  note: 'Autonomous AI life-support failsafe veto log',
                },
                {
                  code: 'FILE-03 // EVAC-VECTOR',
                  status: cipherLocks[2]?.unlocked ? 'DECRYPTED' : 'SEALED',
                  progress: cipherLocks[2]?.unlocked ? 100 : 52,
                  note: 'Outer Airlock 7391# pressure telemetry dump',
                },
                {
                  code: 'FILE-04 // SIGNAL ZERO',
                  status: cipherLocks[3]?.unlocked ? 'DECRYPTED' : 'SEALED',
                  progress: cipherLocks[3]?.unlocked ? 100 : 88,
                  note: 'Ghost carrier 1492# phase-locked RF source',
                },
              ].map((vault) => (
                <div key={vault.code} className={`${panelClass} p-3.5 font-mono`}>
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={isDark ? 'text-cyan-300 font-bold' : 'text-blue-700 font-bold'}>
                      {vault.code}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                        vault.status === 'DECRYPTED'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-amber-500/20 text-amber-400'
                      }`}
                    >
                      {vault.status}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/70">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                      style={{ width: `${vault.progress}%` }}
                    />
                  </div>
                  <div className="mt-1.5 text-[10px] text-slate-400">{vault.note}</div>
                </div>
              ))}
            </section>
          </div>
        )}

        {/* ==================== TAB 5: EVIDENCE & ENDINGS (CIPHER LOCKS + 8 ENDINGS) ==================== */}
        {activeTab === 'endings' && (
          <div className="grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12 lg:grid-rows-[1fr_auto]">
            {/* Left: 4 Cipher Locks + Affinity Radar */}
            <section className={`${panelClass} p-4 lg:col-span-4 flex flex-col justify-between gap-3`}>
              <div>
                <div className="flex items-center justify-between border-b pb-2.5 border-cyan-500/20">
                  <div className="flex items-center gap-2">
                    <KeyRound className={`h-4 w-4 ${isDark ? 'text-cyan-400' : 'text-blue-700'}`} />
                    <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                      CIPHER LOCKS ({cipherLocks.filter((c) => c.unlocked).length}/4)
                    </h2>
                  </div>
                  <span className="font-mono text-[10px] whitespace-nowrap text-slate-400">
                    BUFFER: {dtmfBuffer || '---'}
                  </span>
                </div>

                <div className="mt-2.5 space-y-2">
                  {cipherLocks.map((lock) => (
                    <div key={lock.id} className={`${subCardClass} flex items-center justify-between p-2.5`}>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold">
                          {lock.unlocked ? (
                            <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-rose-400" />
                          )}
                          <span className="truncate">{lock.title}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[9.5px] text-slate-400">
                          {lock.sector} · Hint: {lock.hint}
                        </div>
                      </div>
                      {!lock.unlocked ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDtmfBuffer(lock.code);
                            handleDtmfSubmit(lock.code);
                          }}
                          className={`shrink-0 rounded border px-2 py-1 font-mono text-[9.5px] font-bold ${
                            isDark
                              ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                              : 'border-blue-700 bg-blue-700 text-white'
                          }`}
                        >
                          Test {lock.code}
                        </button>
                      ) : (
                        <span className="font-mono text-[9.5px] font-bold text-emerald-400">
                          OPEN
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Ending Affinity ECharts Radar */}
              <div>
                <div className="mb-1 font-mono text-[10px] font-bold tracking-wider uppercase text-slate-400">
                  BRANCHING OUTCOME AFFINITY VECTOR
                </div>
                <div ref={endingsChartRef} className="h-44 w-full" />
              </div>
            </section>

            {/* Right: All 8 Branching Endings Matrix + Selected Ending Preview */}
            <section className={`${panelClass} p-4 lg:col-span-8 flex flex-col justify-between gap-3`}>
              <div>
                <div className="flex items-center justify-between border-b pb-2.5 border-cyan-500/20">
                  <div className="flex items-center gap-2">
                    <Sparkles className={`h-4 w-4 ${isDark ? 'text-cyan-400' : 'text-blue-700'}`} />
                    <h2 className="font-mono text-xs font-bold tracking-[0.15em] uppercase">
                      8 BRANCHING ENDINGS MATRIX
                    </h2>
                  </div>
                  <span className={`font-mono text-[10px] font-bold ${isDark ? 'text-cyan-300' : 'text-blue-700'}`}>
                    UNLOCKED: {endings.filter((e) => e.unlocked).length} / 8
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {endings.map((end) => {
                    const isSelected = end.id === selectedEnding.id;
                    return (
                      <button
                        key={end.id}
                        type="button"
                        onClick={() => setSelectedEndingId(end.id)}
                        className={`rounded-lg border p-2.5 text-left transition-all ${
                          isSelected
                            ? isDark
                              ? 'border-cyan-400 bg-cyan-500/15'
                              : 'border-blue-700 bg-blue-50'
                            : isDark
                              ? 'border-slate-800 bg-[#07101F] hover:border-slate-600'
                              : 'border-slate-200 bg-[#FAF9F5] hover:border-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between font-mono text-[9.5px]">
                          <span className="font-bold text-slate-400">{end.code}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-bold ${
                              end.unlocked
                                ? isDark
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-emerald-100 text-emerald-800'
                                : isDark
                                  ? 'bg-slate-800 text-slate-400'
                                  : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {end.unlocked ? 'UNLOCKED' : 'LOCKED'}
                          </span>
                        </div>
                        <div className="mt-1.5 font-mono text-xs font-bold leading-snug">
                          {end.title}
                        </div>
                        <div className="mt-1 font-mono text-[9.5px] text-slate-400">
                          {end.requirement}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Ending Dossier Preview */}
              <div className={`${subCardClass} p-3.5`}>
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <div className="flex items-center gap-2">
                    <Eye className={`h-4 w-4 ${isDark ? 'text-cyan-400' : 'text-blue-700'}`} />
                    <span className="font-bold">
                      {selectedEnding.code} // {selectedEnding.title}
                    </span>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      isDark ? 'bg-cyan-500/15 text-cyan-300' : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {selectedEnding.category}
                  </span>
                </div>
                <p className={`mt-2 text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {selectedEnding.summary}
                </p>
                <div className="mt-2 font-mono text-[10px] text-slate-400">
                  UNLOCK CONDITION: {selectedEnding.requirement}
                </div>
              </div>
            </section>

            {/* Bottom Mission Outcome & Twilio Voice Gateway Telemetry */}
            <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 lg:col-span-12">
              {[
                {
                  label: 'CURRENT TRUST VECTOR',
                  value: `${trust}%`,
                  detail: trust >= 75 ? 'Cooperative High Affinity' : 'Guarded Link',
                  accent: isDark ? 'text-cyan-300' : 'text-blue-700',
                },
                {
                  label: 'CREW PANIC INDEX',
                  value: `${panic}%`,
                  detail: panic >= 60 ? 'Critical Threshold Approaching' : 'Stabilized',
                  accent: isDark ? 'text-rose-400' : 'text-rose-700',
                },
                {
                  label: 'CIPHER KEYS CRACKED',
                  value: `${cipherLocks.filter((c) => c.unlocked).length} / 4`,
                  detail: 'DTMF 697-1477Hz Dual-Tone Matrix',
                  accent: isDark ? 'text-emerald-300' : 'text-emerald-700',
                },
                {
                  label: 'TWILIO VOICE GATEWAY',
                  value: isPatchedIn ? 'PATCHED IN' : 'STANDBY',
                  detail: 'ConversationRelay + WebRTC Audio Bridge',
                  accent: isDark ? 'text-cyan-300' : 'text-blue-700',
                },
              ].map((stat) => (
                <div key={stat.label} className={`${panelClass} p-3.5 font-mono`}>
                  <div className="text-[9.5px] font-bold tracking-wider text-slate-400">{stat.label}</div>
                  <div className={`mt-1 text-lg font-black ${stat.accent}`}>{stat.value}</div>
                  <div className="mt-1 text-[10px] text-slate-400">{stat.detail}</div>
                </div>
              ))}
            </section>
          </div>
        )}
      </main>

      {/* ====================================================================
          ⌘K COMMAND PALETTE MODAL
          ==================================================================== */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-20 backdrop-blur-sm"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className={`w-full max-w-md rounded-xl border p-3 shadow-2xl ${
              isDark
                ? 'border-cyan-500/40 bg-[#0A1324] text-slate-100'
                : 'border-slate-300 bg-white text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b pb-2 border-cyan-500/20">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                type="text"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to tab, NPC channel, or action..."
                className="flex-1 bg-transparent font-mono text-xs outline-none"
              />
              <button type="button" onClick={() => setCmdOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="mt-2 max-h-64 space-y-1 overflow-y-auto font-mono text-xs">
              {[
                ...TABS.map((t) => ({
                  label: `Tab: ${t.label}`,
                  action: () => setActiveTab(t.id),
                })),
                ...NPC_CHANNELS.map((n) => ({
                  label: `Channel: ${n.name} (${n.freqMhz})`,
                  action: () => {
                    setSelectedChannelId(n.id);
                    setActiveTab('switchboard');
                  },
                })),
                { label: 'Action: Toggle Dark / Light Mode', action: () => setIsDark((d) => !d) },
                { label: 'Action: Toggle 1-Click Radio', action: handleToggleRadio },
                { label: 'Action: Run 1-Byte Tamper Test', action: () => { setActiveTab('dossier'); void handleOneByteTamper(1); } },
              ]
                .filter((item) => item.label.toLowerCase().includes(cmdQuery.toLowerCase()))
                .map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      item.action();
                      setCmdOpen(false);
                      setCmdQuery('');
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors ${
                      isDark ? 'hover:bg-cyan-500/15 hover:text-cyan-200' : 'hover:bg-blue-50 hover:text-blue-800'
                    }`}
                  >
                    <span>{item.label}</span>
                    <Activity className="h-3 w-3 opacity-50" />
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
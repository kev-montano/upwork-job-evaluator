import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import {
  ThumbsUp, ThumbsDown, Minus, ChevronDown, ChevronUp, ChevronLeft, ChevronRight,
  Plus, ExternalLink, Calendar, Clock, MapPin, Star,
  Users, Shield, Briefcase, X, MessageSquare, TrendingUp,
  ArrowUpDown, SlidersHorizontal, FileText, Sparkles, LayoutList, Rows3,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Job {
  i: number;
  uid: string;
  title: string;
  url: string;
  type: string;
  budget: string;
  level: string;
  duration: string;
  engagement: string | null;
  desc: string;
  skills: string[];
  proposals: string;
  connects: number | null;
  published: string;
  hires: number;
  client: {
    hires: number | null;
    spent: number | null;
    verified: boolean | null;
    country: string | null;
    rating: number | null;
  };
  premium: boolean;
  enterprise: boolean;
}

type VoteType = 'up' | 'neutral' | 'down';

interface JudgeVote {
  vote: VoteType | null;
  comment: string;
}

interface Judge {
  id: string;
  name: string;
}

type EvaluationData = Record<string, Record<string, JudgeVote>>;

type ContractFilter = 'all' | 'fixed' | 'hourly';
type BudgetFilter   = 'all' | 'defined' | 'tbd';
type SortOrder      = 'default' | 'fixed-asc' | 'fixed-desc';

// ─── Constants ────────────────────────────────────────────────────────────────

const VOTE_SCORES: Record<VoteType, number> = { up: 10, neutral: 5, down: 0 };
const STORAGE_EVALS = 'upwork_evaluations_v1';
const STORAGE_JUDGES = 'upwork_judges_v1';

const DEFAULT_JUDGES: Judge[] = [
  { id: 'rodrigo', name: 'Rodrigo' },
  { id: 'rodro', name: 'Rodro' },
  { id: 'ruben', name: 'Rubén' },
  { id: 'kevin', name: 'Kevin' },
  { id: 'walter', name: 'Walter' },
];

const AVATAR_COLORS = [
  'bg-violet-500', 'bg-blue-500', 'bg-emerald-500',
  'bg-orange-500', 'bg-rose-500', 'bg-cyan-500',
  'bg-amber-600', 'bg-indigo-500', 'bg-pink-500', 'bg-teal-500',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function calcScore(votes: Record<string, JudgeVote> = {}): number | null {
  const valid = Object.values(votes).filter(v => v.vote !== null);
  if (!valid.length) return null;
  const total = valid.reduce((s, v) => s + VOTE_SCORES[v.vote!], 0);
  return Math.round((total / valid.length) * 10) / 10;
}

function getScoreTheme(score: number | null) {
  if (score === null)
    return { bar: 'bg-slate-50 border-b border-slate-100', card: 'border-slate-200', text: 'text-slate-400', label: 'Pendiente de evaluación', icon: '⏳', badge: 'bg-slate-100 text-slate-500' };
  if (score > 7)
    return { bar: 'bg-gradient-to-r from-green-50 to-emerald-50 border-b border-green-100', card: 'border-green-300', text: 'text-green-700', label: 'Posible Lead', icon: '✅', badge: 'bg-green-100 text-green-700' };
  if (score === 7)
    return { bar: 'bg-gradient-to-r from-yellow-50 to-amber-50 border-b border-yellow-100', card: 'border-yellow-300', text: 'text-yellow-700', label: 'Borderline', icon: '⚠️', badge: 'bg-yellow-100 text-yellow-700' };
  return { bar: 'bg-gradient-to-r from-red-50 to-rose-50 border-b border-red-100', card: 'border-red-300', text: 'text-red-600', label: 'No es Lead', icon: '❌', badge: 'bg-red-100 text-red-600' };
}

function avatarColor(id: string) {
  const h = id.split('').reduce((a, c, i) => a + c.charCodeAt(0) * (i + 1), 0);
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function initials(name: string) { return name.slice(0, 1).toUpperCase(); }

function relativeDate(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (d === 0) return 'Hoy';
  if (d === 1) return 'Ayer';
  if (d < 7) return `Hace ${d} días`;
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

function fmtMoney(n: number | null) {
  if (!n) return '—';
  return n >= 1000 ? `$${Math.floor(n / 1000)}K+` : `$${n}`;
}

function isTBD(job: Job) {
  return job.budget === 'TBD' || job.budget === 'Hourly: TBD';
}

function fixedAmount(job: Job): number {
  const m = job.budget.match(/\$(\d+(?:,\d+)?)/);
  return m ? parseInt(m[1].replace(',', '')) : 0;
}

function applyContractFilter(jobs: Job[], f: ContractFilter): Job[] {
  if (f === 'fixed')  return jobs.filter(j => j.type === 'Fixed');
  if (f === 'hourly') return jobs.filter(j => j.type === 'Hourly');
  return jobs;
}

function applyBudgetFilter(jobs: Job[], f: BudgetFilter): Job[] {
  if (f === 'tbd')     return jobs.filter(isTBD);
  if (f === 'defined') return jobs.filter(j => !isTBD(j));
  return jobs;
}

function applySort(jobs: Job[], sort: SortOrder): Job[] {
  if (sort === 'default') return jobs;
  return [...jobs].sort((a, b) => {
    const diff = fixedAmount(a) - fixedAmount(b);
    return sort === 'fixed-asc' ? diff : -diff;
  });
}

// ─── JudgeRow ─────────────────────────────────────────────────────────────────

interface JudgeRowProps {
  judge: Judge;
  vote: JudgeVote;
  onVote: (v: VoteType | null) => void;
  onComment: (c: string) => void;
}

function JudgeRow({ judge, vote, onVote, onComment }: JudgeRowProps) {
  const [open, setOpen] = useState(false);
  const evaluated = vote.vote !== null;
  const color = avatarColor(judge.id);

  const voteBtn = (type: VoteType, icon: React.ReactNode, active: string, hover: string, label: string) => (
    <button
      onClick={() => onVote(vote.vote === type ? null : type)}
      title={label}
      className={cn(
        'flex items-center justify-center w-9 h-9 rounded-xl border transition-all duration-150 font-medium',
        vote.vote === type
          ? cn('border shadow-sm scale-105', active)
          : cn('bg-white border-slate-200 text-slate-400', hover)
      )}
    >
      {icon}
    </button>
  );

  return (
    <div className={cn(
      'rounded-xl border transition-all duration-200',
      evaluated
        ? 'bg-white border-slate-200 shadow-sm'
        : 'bg-slate-50/60 border-dashed border-slate-200'
    )}>
      <div className="flex items-center gap-3 px-3 py-2.5">
        {/* Avatar */}
        <div className="relative flex-shrink-0">
          <div className={cn('w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-sm', color)}>
            {initials(judge.name)}
          </div>
          <span className={cn(
            'absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white flex items-center justify-center',
            evaluated ? 'bg-green-500' : 'bg-slate-300'
          )}>
            {evaluated && <svg className="w-2 h-2 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
          </span>
        </div>

        {/* Name */}
        <span className="text-sm font-semibold text-slate-700 w-16 flex-shrink-0">{judge.name}</span>

        {/* Votes */}
        <div className="flex items-center gap-1.5 flex-1">
          {voteBtn('up',
            <ThumbsUp className="w-4 h-4" />,
            'bg-green-100 text-green-700 border-green-300',
            'hover:bg-green-50 hover:text-green-600 hover:border-green-200',
            'Thumbs Up — 10 pts'
          )}
          {voteBtn('neutral',
            <Minus className="w-4 h-4" />,
            'bg-amber-100 text-amber-700 border-amber-300',
            'hover:bg-amber-50 hover:text-amber-600 hover:border-amber-200',
            'Neutral — 5 pts'
          )}
          {voteBtn('down',
            <ThumbsDown className="w-4 h-4" />,
            'bg-red-100 text-red-700 border-red-300',
            'hover:bg-red-50 hover:text-red-600 hover:border-red-200',
            'Thumbs Down — 0 pts'
          )}
        </div>

        {/* Score chip */}
        <div className="flex items-center gap-2">
          {vote.vote !== null && (
            <span className={cn(
              'text-xs font-bold px-2 py-0.5 rounded-full min-w-[32px] text-center',
              vote.vote === 'up' ? 'bg-green-100 text-green-700' :
              vote.vote === 'neutral' ? 'bg-amber-100 text-amber-700' :
              'bg-red-100 text-red-700'
            )}>
              {VOTE_SCORES[vote.vote]}
            </span>
          )}

          {/* Comment toggle */}
          <button
            onClick={() => setOpen(o => !o)}
            className={cn(
              'flex items-center justify-center w-8 h-8 rounded-lg border transition-all',
              vote.comment || open
                ? 'bg-blue-50 border-blue-200 text-blue-600'
                : 'bg-white border-slate-200 text-slate-400 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-500'
            )}
            title="Comentario"
          >
            <MessageSquare className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Comment preview (if closed but has comment) */}
      {!open && vote.comment && (
        <p className="text-xs text-slate-500 italic px-3 pb-2.5 pl-14 line-clamp-1">
          "{vote.comment}"
        </p>
      )}

      {/* Comment editor */}
      {open && (
        <div className="px-3 pb-3 pl-14">
          <textarea
            value={vote.comment}
            onChange={e => onComment(e.target.value)}
            placeholder="Escribe tu opinión sobre este trabajo..."
            rows={2}
            className="w-full text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-300 placeholder:text-slate-400 transition-all"
          />
        </div>
      )}
    </div>
  );
}

// ─── JobCard ──────────────────────────────────────────────────────────────────

interface JobCardProps {
  job: Job;
  judges: Judge[];
  jobVotes: Record<string, JudgeVote>;
  onVote: (judgeId: string, vote: VoteType | null) => void;
  onComment: (judgeId: string, comment: string) => void;
  index: number;
}

const DESC_LIMIT = 220;

function JobCard({ job, judges, jobVotes, onVote, onComment, index }: JobCardProps) {
  const [descOpen, setDescOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'notes' | 'ai'>('notes');
  const score = calcScore(jobVotes);
  const theme = getScoreTheme(score);
  const isLongDesc = job.desc.length > DESC_LIMIT;
  const displayDesc = descOpen ? job.desc : job.desc.slice(0, DESC_LIMIT);
  const votedCount = Object.values(jobVotes).filter(v => v.vote !== null).length;

  return (
    <div className={cn(
      'rounded-2xl border-2 overflow-hidden bg-white shadow-sm hover:shadow-md transition-all duration-200',
      theme.card
    )}>
      {/* ── Status Bar ─────────────────────────────── */}
      <div className={cn('px-6 py-2.5 flex items-center justify-between', theme.bar)}>
        <div className="flex items-center gap-2">
          <span className="text-base leading-none">{theme.icon}</span>
          <span className={cn('text-xs font-semibold', theme.text)}>{theme.label}</span>
          {score === null && (
            <span className="text-xs text-slate-400 font-normal">
              · {votedCount}/{judges.length} han evaluado
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {score !== null && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500">Nota global:</span>
              <span className={cn('text-xl font-black', theme.text)}>{score}</span>
              <span className="text-xs text-slate-400">/10</span>
              <span className="text-xs text-slate-400 ml-1">({votedCount}/{judges.length})</span>
            </div>
          )}
          <span className="text-xs text-slate-400 font-mono">#{index + 1}</span>
        </div>
      </div>

      {/* ── Tab Bar ──────────────────────────────── */}
      <div className="flex items-center gap-0 border-b border-slate-200 px-6 bg-slate-50/60">
        <button
          onClick={() => setActiveTab('notes')}
          className={cn(
            'inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-all duration-150',
            activeTab === 'notes'
              ? 'border-slate-800 text-slate-900 bg-white rounded-t-lg'
              : 'border-transparent text-slate-400 hover:text-slate-600 hover:border-slate-300'
          )}
        >
          <FileText className="w-4 h-4" />
          <span>Detalles</span>
        </button>
        <button
          onClick={() => setActiveTab('ai')}
          className={cn(
            'inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-all duration-150',
            activeTab === 'ai'
              ? 'border-purple-500 text-purple-600 bg-white rounded-t-lg'
              : 'border-transparent text-slate-400 hover:text-slate-600 hover:border-purple-200'
          )}
        >
          <Sparkles className="w-4 h-4" />
          <span>IA</span>
        </button>
      </div>

      <div className="p-6">
        {/* ── AI Tab ──────────────────────────────── */}
        {activeTab === 'ai' && (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-3">
            <div className="w-14 h-14 rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center">
              <Sparkles className="w-7 h-7 text-purple-400" />
            </div>
            <p className="text-sm font-medium text-slate-500">Análisis de IA</p>
            <p className="text-xs text-slate-400">Próximamente…</p>
          </div>
        )}

        {/* ── Notes Tab (contenido actual) ─────────── */}
        {activeTab === 'notes' && <>

        {/* ── Title + Badges ──────────────────────── */}
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <a
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-start gap-2 flex-1 min-w-0"
          >
            <h2 className="text-lg font-bold text-slate-900 leading-snug group-hover:text-blue-600 transition-colors">
              {job.title}
            </h2>
            <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-blue-500 transition-colors mt-0.5 flex-shrink-0" />
          </a>
          <div className="flex flex-wrap gap-2 flex-shrink-0">
            <span className={cn(
              'inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border',
              job.type === 'Hourly'
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-purple-50 text-purple-700 border-purple-200'
            )}>
              {job.type === 'Hourly' ? '⏱' : '📦'} {job.type === 'Hourly' ? 'Por Hora' : 'Precio Fijo'}
            </span>
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              💰 {job.budget}
            </span>
            {job.premium && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                ⭐ Premium
              </span>
            )}
          </div>
        </div>

        {/* ── Meta Row ────────────────────────────── */}
        <div className="flex flex-wrap gap-x-5 gap-y-2 mb-4 text-xs text-slate-500">
          {job.level && job.level !== 'Experience Level' && (
            <span className="flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-slate-400" />
              {job.level}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            {job.duration}
          </span>
          {job.engagement && job.engagement !== 'Not sure' && (
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              {job.engagement}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            {relativeDate(job.published)}
          </span>
          <span className="flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-slate-400" />
            {job.proposals} propuestas
          </span>
        </div>

        {/* ── Client Info ─────────────────────────── */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 bg-slate-50 rounded-xl border border-slate-100 mb-4 text-xs text-slate-600">
          {job.client.country && (
            <span className="flex items-center gap-1.5">
              <MapPin className="w-3 h-3 text-slate-400" />
              <strong className="font-medium text-slate-700">{job.client.country}</strong>
            </span>
          )}
          {job.client.rating !== null && job.client.rating > 0 && (
            <span className="flex items-center gap-1">
              <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
              <strong className="font-medium text-slate-700">{job.client.rating}</strong>
            </span>
          )}
          {job.client.spent !== null && (
            <span className="flex items-center gap-1.5">
              <span>💵</span>
              <strong className="font-medium text-slate-700">{fmtMoney(job.client.spent)}</strong>
              <span className="text-slate-400">gastados</span>
            </span>
          )}
          {job.client.hires !== null && job.client.hires > 0 && (
            <span className="flex items-center gap-1.5">
              <span>🤝</span>
              <strong className="font-medium text-slate-700">{job.client.hires}</strong>
              <span className="text-slate-400">contrataciones</span>
            </span>
          )}
          {job.client.verified && (
            <span className="flex items-center gap-1 text-green-600 font-medium">
              <Shield className="w-3 h-3" />
              Pago verificado
            </span>
          )}
          {job.hires > 1 && (
            <span className="flex items-center gap-1.5">
              <span>👥</span>
              <span>Busca <strong className="font-medium text-slate-700">{job.hires}</strong> freelancers</span>
            </span>
          )}
        </div>

        {/* ── Description ─────────────────────────── */}
        <div className="mb-4">
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {displayDesc}
            {isLongDesc && !descOpen && (
              <span className="text-slate-400">…</span>
            )}
          </p>
          {isLongDesc && (
            <button
              onClick={() => setDescOpen(o => !o)}
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors"
            >
              {descOpen
                ? <><ChevronUp className="w-3.5 h-3.5" /> Ver menos</>
                : <><ChevronDown className="w-3.5 h-3.5" /> Ver más ({job.desc.length - DESC_LIMIT} chars más)</>
              }
            </button>
          )}
        </div>

        {/* ── Skills ──────────────────────────────── */}
        {job.skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-5">
            {job.skills.map(skill => (
              <span
                key={skill}
                className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100"
              >
                {skill}
              </span>
            ))}
          </div>
        )}

        {/* ── Divider ─────────────────────────────── */}
        <div className="border-t border-slate-100 mb-5" />

        {/* ── Judges Section ──────────────────────── */}
        <div>
          {/* Judge section header */}
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              ⚖️ Evaluación de Jueces
            </h3>
            {/* Mini avatars summary */}
            <div className="flex items-center -space-x-1.5">
              {judges.map(judge => {
                const v = jobVotes[judge.id];
                const voted = v?.vote != null;
                return (
                  <div
                    key={judge.id}
                    title={`${judge.name}: ${voted ? (v.vote === 'up' ? '👍' : v.vote === 'neutral' ? '↔' : '👎') : 'Sin evaluar'}`}
                    className={cn(
                      'w-6 h-6 rounded-full border-2 border-white flex items-center justify-center text-white text-xs font-bold shadow-sm',
                      avatarColor(judge.id),
                      !voted && 'opacity-40'
                    )}
                  >
                    {initials(judge.name)}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Judge rows */}
          <div className="space-y-2">
            {judges.map(judge => (
              <JudgeRow
                key={judge.id}
                judge={judge}
                vote={jobVotes[judge.id] ?? { vote: null, comment: '' }}
                onVote={v => onVote(judge.id, v)}
                onComment={c => onComment(judge.id, c)}
              />
            ))}
          </div>

          {/* Score legend */}
          <div className="mt-3 flex items-center gap-4 text-xs text-slate-400 pl-1">
            <span className="flex items-center gap-1"><ThumbsUp className="w-3 h-3 text-green-500" /> 10 pts</span>
            <span className="flex items-center gap-1"><Minus className="w-3 h-3 text-amber-500" /> 5 pts</span>
            <span className="flex items-center gap-1"><ThumbsDown className="w-3 h-3 text-red-400" /> 0 pts</span>
            <span className="text-slate-300">·</span>
            <span>Mínimo para lead: <strong className="text-slate-500">7.0</strong></span>
          </div>
        </div>

        </> /* end notes tab */}
      </div>
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────

interface Props {
  jobs: Job[];
}

export default function JobEvaluationApp({ jobs }: Props) {
  const [evaluations, setEvaluations] = useState<EvaluationData>({});
  const [judges, setJudges] = useState<Judge[]>(DEFAULT_JUDGES);
  const [newName, setNewName] = useState('');
  const [addingJudge, setAddingJudge] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [contractFilter, setContractFilter] = useState<ContractFilter>('all');
  const [budgetFilter, setBudgetFilter]     = useState<BudgetFilter>('all');
  const [sortOrder, setSortOrder]           = useState<SortOrder>('default');
  const [filterOpen, setFilterOpen]           = useState(false);
  const [pendingContract, setPendingContract] = useState<ContractFilter>('all');
  const [pendingBudget, setPendingBudget]     = useState<BudgetFilter>('all');
  const [pendingSort, setPendingSort]         = useState<SortOrder>('default');
  const [focusedIndex, setFocusedIndex]       = useState(0);
  const [viewMode, setViewMode]               = useState<'single' | 'list'>('single');
  const [listPage, setListPage]               = useState(0);
  const filterRef = useRef<HTMLDivElement>(null);
  const LIST_PAGE_SIZE = 10;

  // Load from localStorage
  useEffect(() => {
    try {
      const e = localStorage.getItem(STORAGE_EVALS);
      const j = localStorage.getItem(STORAGE_JUDGES);
      if (e) setEvaluations(JSON.parse(e));
      if (j) setJudges(JSON.parse(j));
    } catch {}
    setHydrated(true);
  }, []);

  // Persist evaluations
  useEffect(() => {
    if (hydrated) localStorage.setItem(STORAGE_EVALS, JSON.stringify(evaluations));
  }, [evaluations, hydrated]);

  // Persist judges
  useEffect(() => {
    if (hydrated) localStorage.setItem(STORAGE_JUDGES, JSON.stringify(judges));
  }, [judges, hydrated]);

  // Sync pending state when popover opens
  useEffect(() => {
    if (filterOpen) {
      setPendingContract(contractFilter);
      setPendingBudget(budgetFilter);
      setPendingSort(sortOrder);
    }
  }, [filterOpen]);

  // Close popover on outside click
  useEffect(() => {
    if (!filterOpen) return;
    const handler = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [filterOpen]);

  const applyFilters = () => {
    setContractFilter(pendingContract);
    setBudgetFilter(pendingBudget);
    setSortOrder(pendingSort);
    setFocusedIndex(0);
    setFilterOpen(false);
  };

  // Reset focus and list page when filters change
  useEffect(() => {
    setFocusedIndex(0);
    setListPage(0);
  }, [contractFilter, budgetFilter, sortOrder]);

  const handleVote = useCallback((jobUid: string, judgeId: string, vote: VoteType | null) => {
    setEvaluations(prev => ({
      ...prev,
      [jobUid]: {
        ...prev[jobUid],
        [judgeId]: { ...(prev[jobUid]?.[judgeId] ?? { vote: null, comment: '' }), vote },
      },
    }));
  }, []);

  const handleComment = useCallback((jobUid: string, judgeId: string, comment: string) => {
    setEvaluations(prev => ({
      ...prev,
      [jobUid]: {
        ...prev[jobUid],
        [judgeId]: { ...(prev[jobUid]?.[judgeId] ?? { vote: null, comment: '' }), comment },
      },
    }));
  }, []);

  const addJudge = () => {
    const name = newName.trim();
    if (!name) return;
    const id = `${name.toLowerCase().replace(/\s+/g, '_')}_${Date.now()}`;
    setJudges(prev => [...prev, { id, name }]);
    setNewName('');
    setAddingJudge(false);
  };

  const removeJudge = (id: string) => {
    if (DEFAULT_JUDGES.some(j => j.id === id)) return; // don't remove defaults
    setJudges(prev => prev.filter(j => j.id !== id));
  };

  // Counts for each filter pill (always over full list)
  const contractCounts: Record<ContractFilter, number> = useMemo(() => ({
    all:    jobs.length,
    fixed:  jobs.filter(j => j.type === 'Fixed').length,
    hourly: jobs.filter(j => j.type === 'Hourly').length,
  }), [jobs]);

  const budgetCounts: Record<BudgetFilter, number> = useMemo(() => ({
    all:     jobs.length,
    defined: jobs.filter(j => !isTBD(j)).length,
    tbd:     jobs.filter(isTBD).length,
  }), [jobs]);

  // Filtered + sorted jobs (both filters combined)
  const visibleJobs = useMemo(
    () => applySort(
            applyBudgetFilter(
              applyContractFilter(jobs, contractFilter),
              budgetFilter
            ),
            sortOrder
          ),
    [jobs, contractFilter, budgetFilter, sortOrder]
  );

  // Keyboard navigation ← →
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft')  setFocusedIndex(i => Math.max(0, i - 1));
      if (e.key === 'ArrowRight') setFocusedIndex(i => Math.min(visibleJobs.length - 1, i + 1));
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [visibleJobs.length]);

  // Summary stats (over all jobs, not just visible)
  const leads   = jobs.filter(j => { const s = calcScore(evaluations[j.uid] ?? {}); return s !== null && s >= 7; }).length;
  const noLeads = jobs.filter(j => { const s = calcScore(evaluations[j.uid] ?? {}); return s !== null && s < 7; }).length;
  const pending = jobs.filter(j => calcScore(evaluations[j.uid] ?? {}) === null).length;

  const activeFilterCount =
    (contractFilter !== 'all' ? 1 : 0) +
    (budgetFilter !== 'all' ? 1 : 0) +
    (sortOrder !== 'default' ? 1 : 0);

  if (!hydrated) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="text-slate-400 text-sm animate-pulse">Cargando evaluador…</div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/20">
      {/* ── Sticky Header ──────────────────────────── */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200 shadow-sm">
        <div className="max-w-4xl mx-auto px-4 py-3.5">
          <div className="flex items-center gap-4 flex-wrap">
            {/* Title */}
            <div className="flex-1 min-w-0">
              <h1 className="text-base font-black text-slate-900 tracking-tight">
                Job Evaluator
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">{jobs.length} trabajos · {judges.length} jueces</p>
            </div>

            {/* Stats pills */}
            <div className="flex items-center gap-2 text-xs">
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-50 text-green-700 font-semibold border border-green-200">
                ✅ {leads} leads
              </span>
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 text-red-600 font-semibold border border-red-200">
                ❌ {noLeads} no leads
              </span>
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 font-semibold border border-slate-200">
                ⏳ {pending} pendientes
              </span>
            </div>

            {/* Judges manager */}
            <div className="flex items-center gap-2">
              {/* Judge chips */}
              <div className="hidden md:flex items-center -space-x-1">
                {judges.map(j => (
                  <div
                    key={j.id}
                    title={j.name}
                    className={cn('w-7 h-7 rounded-full border-2 border-white flex items-center justify-center text-white text-xs font-bold shadow-sm', avatarColor(j.id))}
                  >
                    {initials(j.name)}
                  </div>
                ))}
              </div>

              {/* Add judge form */}
              {addingJudge ? (
                <div className="flex items-center gap-2 animate-in slide-in-from-right-4">
                  <input
                    type="text"
                    value={newName}
                    onChange={e => setNewName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') addJudge(); if (e.key === 'Escape') setAddingJudge(false); }}
                    placeholder="Nombre del juez…"
                    autoFocus
                    className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 w-40 focus:outline-none focus:ring-2 focus:ring-blue-300 focus:border-blue-400"
                  />
                  <button
                    onClick={addJudge}
                    className="text-sm bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-medium transition-colors"
                  >
                    Agregar
                  </button>
                  <button
                    onClick={() => { setAddingJudge(false); setNewName(''); }}
                    className="text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setAddingJudge(true)}
                  className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 border border-slate-200 hover:border-slate-300 hover:bg-slate-50 px-3 py-1.5 rounded-lg font-medium transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Agregar juez</span>
                </button>
              )}
            </div>

            {/* ── Filter popover trigger ── */}
            <div className="relative" ref={filterRef}>
              <button
                onClick={() => setFilterOpen(v => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg font-medium border transition-all',
                  filterOpen || activeFilterCount > 0
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                )}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Filtros</span>
                {activeFilterCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-white text-blue-600 text-[10px] font-black flex items-center justify-center leading-none">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {/* ── Popover ── */}
              {filterOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
                  <div className="px-4 pt-4 pb-3 border-b border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-800">Filtros y orden</span>
                      <span className="text-xs text-slate-400">{visibleJobs.length} / {jobs.length} trabajos</span>
                    </div>
                  </div>

                  <div className="px-4 py-3 space-y-4">
                    {/* Contract type */}
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Contrato</p>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { key: 'all',    label: 'Todos',     emoji: '🗂️', count: contractCounts.all },
                          { key: 'hourly', label: 'Por Hora',  emoji: '⏱',  count: contractCounts.hourly },
                          { key: 'fixed',  label: 'Precio Fijo', emoji: '📦', count: contractCounts.fixed },
                        ] as { key: ContractFilter; label: string; emoji: string; count: number }[]).map(({ key, label, emoji, count }) => (
                          <button
                            key={key}
                            onClick={() => setPendingContract(key)}
                            className={cn(
                              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all',
                              pendingContract === key
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                            )}
                          >
                            <span>{emoji}</span>{label}
                            <span className={cn('text-[10px] font-bold px-1 py-0.5 rounded-full', pendingContract === key ? 'bg-white/20' : 'bg-slate-200 text-slate-500')}>
                              {count}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <hr className="border-slate-200" />

                    {/* Budget status */}
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Precio</p>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { key: 'all',     label: 'Todos',    emoji: '💰', count: budgetCounts.all },
                          { key: 'defined', label: 'Definido', emoji: '✅', count: budgetCounts.defined },
                          { key: 'tbd',     label: 'TBD',      emoji: '❓', count: budgetCounts.tbd },
                        ] as { key: BudgetFilter; label: string; emoji: string; count: number }[]).map(({ key, label, emoji, count }) => (
                          <button
                            key={key}
                            onClick={() => setPendingBudget(key)}
                            className={cn(
                              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all',
                              pendingBudget === key
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200'
                            )}
                          >
                            <span>{emoji}</span>{label}
                            <span className={cn('text-[10px] font-bold px-1 py-0.5 rounded-full', pendingBudget === key ? 'bg-white/20' : 'bg-slate-200 text-slate-500')}>
                              {count}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Sort */}
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Ordenar por precio</p>
                      <div className="flex gap-1.5">
                        {([
                          { key: 'default',    label: 'Por defecto',  symbol: <ArrowUpDown className="w-3.5 h-3.5" /> },
                          { key: 'fixed-asc',  label: 'Menor → Mayor', symbol: <span className="font-black text-sm">$</span> },
                          { key: 'fixed-desc', label: 'Mayor → Menor', symbol: <span className="font-black text-sm">$$$</span> },
                        ] as { key: SortOrder; label: string; symbol: React.ReactNode }[]).map(({ key, label, symbol }) => (
                          <button
                            key={key}
                            onClick={() => setPendingSort(key)}
                            title={label}
                            className={cn(
                              'inline-flex items-center justify-center px-4 py-1.5 rounded-full text-xs font-semibold border transition-all flex-1',
                              pendingSort === key
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200'
                            )}
                          >
                            {symbol}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Footer actions */}
                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center gap-2">
                    <button
                      onClick={() => { setPendingContract('all'); setPendingBudget('all'); setPendingSort('default'); }}
                      className="text-xs text-slate-500 hover:text-slate-700 underline underline-offset-2 transition-colors"
                    >
                      Limpiar todo
                    </button>
                    <button
                      onClick={applyFilters}
                      className="ml-auto inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors shadow-sm"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Extra judges (removable) */}
          {judges.filter(j => !DEFAULT_JUDGES.some(d => d.id === j.id)).length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {judges
                .filter(j => !DEFAULT_JUDGES.some(d => d.id === j.id))
                .map(j => (
                  <span
                    key={j.id}
                    className="inline-flex items-center gap-1.5 text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full border border-slate-200"
                  >
                    {j.name}
                    <button onClick={() => removeJudge(j.id)} className="hover:text-red-500 transition-colors">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
            </div>
          )}
        </div>
      </header>


      {/* ── Job Viewer ─────────────────────────────── */}
      <main className="max-w-[68rem] mx-auto px-4 py-8">
        {visibleJobs.length === 0 ? (
          <div className="text-center py-20 text-slate-400">
            <p className="text-4xl mb-3">🔍</p>
            <p className="text-sm font-medium">No hay trabajos con este filtro</p>
          </div>
        ) : viewMode === 'single' ? (
          <>
            {/* ── Single card view ── */}
            <div className="flex items-center gap-3">
              {/* ← Anterior */}
              <div className="sticky top-1/2 flex-shrink-0">
                <button
                  onClick={() => setFocusedIndex(i => Math.max(0, i - 1))}
                  disabled={focusedIndex === 0}
                  title="Anterior (←)"
                  className={cn(
                    'nav-heartbeat w-12 h-12 rounded-full flex items-center justify-center border-2 transition-colors duration-200',
                    'bg-white border-slate-300 text-slate-600'
                  )}
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
              </div>

              {/* Card */}
              <div className="flex-1 min-w-0">
                {(() => {
                  const job = visibleJobs[focusedIndex];
                  const originalIdx = jobs.indexOf(job);
                  return (
                    <JobCard
                      key={job.uid}
                      job={job}
                      index={originalIdx}
                      judges={judges}
                      jobVotes={evaluations[job.uid] ?? {}}
                      onVote={(jId, v) => handleVote(job.uid, jId, v)}
                      onComment={(jId, c) => handleComment(job.uid, jId, c)}
                    />
                  );
                })()}
              </div>

              {/* → Siguiente */}
              <div className="sticky top-1/2 flex-shrink-0">
                <button
                  onClick={() => setFocusedIndex(i => Math.min(visibleJobs.length - 1, i + 1))}
                  disabled={focusedIndex === visibleJobs.length - 1}
                  title="Siguiente (→)"
                  className={cn(
                    'nav-heartbeat w-12 h-12 rounded-full flex items-center justify-center border-2 transition-colors duration-200',
                    'bg-white border-slate-300 text-slate-600'
                  )}
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* Dots + counter + toggle */}
            <div className="mt-5 flex items-center justify-center gap-3">
              <div className="flex items-center gap-1">
                {visibleJobs.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setFocusedIndex(i)}
                    className={cn(
                      'rounded-full transition-all duration-200',
                      i === focusedIndex
                        ? 'w-4 h-2 bg-blue-500'
                        : 'w-2 h-2 bg-slate-300 hover:bg-slate-400'
                    )}
                  />
                ))}
              </div>
              <span className="text-xs text-slate-400 tabular-nums">
                {focusedIndex + 1} / {visibleJobs.length}
              </span>
            </div>

            {/* Switch to list view */}
            <div className="mt-6 flex justify-center">
              <button
                onClick={() => { setViewMode('list'); setListPage(0); }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-500 hover:text-slate-800 hover:border-slate-300 hover:bg-slate-50 transition-all shadow-sm"
              >
                <LayoutList className="w-4 h-4" />
                Ver lista completa paginada
              </button>
            </div>
          </>
        ) : (
          <>
            {/* ── Paginated list view ── */}
            {(() => {
              const totalPages = Math.ceil(visibleJobs.length / LIST_PAGE_SIZE);
              const pageJobs   = visibleJobs.slice(listPage * LIST_PAGE_SIZE, (listPage + 1) * LIST_PAGE_SIZE);

              const PaginationBar = () => (
                <div className="flex items-center justify-between gap-3 py-3">
                  <button
                    onClick={() => setListPage(p => Math.max(0, p - 1))}
                    disabled={listPage === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                  >
                    <ChevronLeft className="w-4 h-4" /> Anterior
                  </button>
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: totalPages }).map((_, pi) => (
                      <button
                        key={pi}
                        onClick={() => setListPage(pi)}
                        className={cn(
                          'w-8 h-8 rounded-lg text-xs font-bold border transition-all',
                          pi === listPage
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                        )}
                      >
                        {pi + 1}
                      </button>
                    ))}
                    <span className="text-xs text-slate-400 ml-1">
                      — {visibleJobs.length} trabajos
                    </span>
                  </div>
                  <button
                    onClick={() => setListPage(p => Math.min(totalPages - 1, p + 1))}
                    disabled={listPage === totalPages - 1}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                  >
                    Siguiente <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              );

              return (
                <>
                  {/* Header: back button + pagination */}
                  <div className="flex items-center justify-between mb-4 gap-4">
                    <button
                      onClick={() => setViewMode('single')}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-500 hover:text-slate-800 hover:border-slate-300 hover:bg-slate-50 transition-all"
                    >
                      <Rows3 className="w-4 h-4" />
                      Vista individual
                    </button>
                    <span className="text-xs text-slate-400">
                      Página {listPage + 1} de {totalPages} · mostrando {pageJobs.length} de {visibleJobs.length}
                    </span>
                  </div>

                  <PaginationBar />

                  <div className="space-y-6 mt-2">
                    {pageJobs.map(job => {
                      const originalIdx = jobs.indexOf(job);
                      return (
                        <JobCard
                          key={job.uid}
                          job={job}
                          index={originalIdx}
                          judges={judges}
                          jobVotes={evaluations[job.uid] ?? {}}
                          onVote={(jId, v) => handleVote(job.uid, jId, v)}
                          onComment={(jId, c) => handleComment(job.uid, jId, c)}
                        />
                      );
                    })}
                  </div>

                  <div className="mt-6">
                    <PaginationBar />
                  </div>
                </>
              );
            })()}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="text-center py-8 text-xs text-slate-400">
        {jobs.length} trabajos scrapeados · Evaluaciones guardadas en localStorage
      </footer>
    </div>
  );
}

'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { getSchedule, pauseSchedule, resumeSchedule, triggerScheduleNow, getScheduleLogs, cronToHuman } from '@/lib/scheduler'
import type { Schedule, ExecutionLog } from '@/lib/scheduler'
import parseLLMJson from '@/lib/jsonParser'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Loader2, X, Plus, Play, Pause, Clock, Mail, TrendingUp, TrendingDown, Minus, BarChart3, RefreshCw, CheckCircle2, XCircle, AlertCircle, ChevronDown, ChevronUp, Calendar, Zap, History, Settings, Activity } from 'lucide-react'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const AGENT_ID = '69919c8a36f33f6ee22dbeca'
const SCHEDULE_ID = '69919c91399dfadeac3763a9'

const LS_KEYS = {
  stocks: 'stock_portfolio_stocks',
  email: 'stock_portfolio_email',
  time: 'stock_portfolio_time',
  timezone: 'stock_portfolio_timezone',
  history: 'stock_portfolio_history',
}

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Asia/Kolkata',
  'Australia/Sydney',
  'UTC',
]

const SAMPLE_STOCKS = ['AAPL', 'MSFT', 'GOOGL', 'NVDA', 'TSLA']

const SAMPLE_RESULT: AnalysisResult = {
  id: 'sample-1',
  timestamp: '2025-02-14T07:00:00Z',
  data: {
    analysis_date: '2025-02-14',
    market_overview: 'Markets showed mixed signals today with tech leading gains. The S&P 500 rose 0.8% while the Nasdaq advanced 1.2%. Treasury yields dipped slightly to 4.12% as investors digested strong retail sales data. Global markets were mostly positive with European indices up modestly.',
    stocks_analyzed: [
      { ticker: 'AAPL', company_name: 'Apple Inc.', current_price: '$185.50', price_change: '+2.3%', sentiment: 'Bullish', key_news: 'Apple announces new AI-powered features for iPhone 17 lineup, expected to drive upgrade cycle.', analyst_rating: 'Buy', recommendation: 'Strong buy on AI momentum and services growth. Price target: $210.' },
      { ticker: 'MSFT', company_name: 'Microsoft Corporation', current_price: '$420.80', price_change: '+1.1%', sentiment: 'Bullish', key_news: 'Microsoft Azure revenue grew 29% YoY, beating estimates. Copilot adoption accelerating across enterprise.', analyst_rating: 'Overweight', recommendation: 'Hold position. Cloud and AI dominance continues. PT: $460.' },
      { ticker: 'GOOGL', company_name: 'Alphabet Inc.', current_price: '$175.20', price_change: '-0.5%', sentiment: 'Neutral', key_news: 'Google faces new antitrust ruling on ad tech. Search market share remains dominant at 91%.', analyst_rating: 'Hold', recommendation: 'Wait for clarity on regulatory outcomes. Fair value near current levels.' },
      { ticker: 'NVDA', company_name: 'NVIDIA Corporation', current_price: '$890.00', price_change: '+3.7%', sentiment: 'Bullish', key_news: 'NVIDIA Blackwell GPU demand exceeds supply by 3x. Major cloud providers expanding orders for 2025.', analyst_rating: 'Strong Buy', recommendation: 'Top pick in semiconductors. AI infrastructure spend shows no signs of slowing. PT: $1050.' },
      { ticker: 'TSLA', company_name: 'Tesla, Inc.', current_price: '$205.30', price_change: '-1.8%', sentiment: 'Bearish', key_news: 'Tesla delivery numbers missed Q1 estimates. Competition intensifying in China and Europe markets.', analyst_rating: 'Sell', recommendation: 'Consider reducing position. Margin pressure expected through H1 2025.' },
    ],
    executive_summary: 'Overall portfolio sentiment is **moderately bullish**. Tech sector continues to benefit from AI tailwinds with NVDA and AAPL showing strongest momentum. MSFT remains a steady performer. GOOGL faces near-term headwinds from regulatory concerns but fundamentals remain solid. TSLA is the weakest position with delivery concerns and margin pressure. Recommend maintaining overweight in AI-exposed names (NVDA, AAPL) while trimming TSLA exposure.',
    email_sent: true,
    email_recipient: 'investor@example.com',
  },
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface StockAnalysis {
  ticker?: string
  company_name?: string
  current_price?: string
  price_change?: string
  sentiment?: string
  key_news?: string
  analyst_rating?: string
  recommendation?: string
}

interface AgentResponse {
  analysis_date?: string
  market_overview?: string
  stocks_analyzed?: StockAnalysis[]
  executive_summary?: string
  email_sent?: boolean
  email_recipient?: string
}

interface AnalysisResult {
  id: string
  timestamp: string
  data: AgentResponse
}

interface DeliveryTime {
  hour: string
  minute: string
  period: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part
  )
}

function getSentimentColor(sentiment?: string): string {
  if (!sentiment) return 'text-muted-foreground'
  const s = sentiment.toLowerCase()
  if (s.includes('bull') || s.includes('positive')) return 'text-emerald-400'
  if (s.includes('bear') || s.includes('negative')) return 'text-red-400'
  return 'text-amber-400'
}

function getSentimentBg(sentiment?: string): string {
  if (!sentiment) return 'bg-muted'
  const s = sentiment.toLowerCase()
  if (s.includes('bull') || s.includes('positive')) return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
  if (s.includes('bear') || s.includes('negative')) return 'bg-red-500/15 text-red-400 border-red-500/30'
  return 'bg-amber-500/15 text-amber-400 border-amber-500/30'
}

function getSentimentIcon(sentiment?: string) {
  if (!sentiment) return <Minus className="h-4 w-4" />
  const s = sentiment.toLowerCase()
  if (s.includes('bull') || s.includes('positive')) return <TrendingUp className="h-4 w-4" />
  if (s.includes('bear') || s.includes('negative')) return <TrendingDown className="h-4 w-4" />
  return <Minus className="h-4 w-4" />
}

function getPriceChangeColor(change?: string): string {
  if (!change) return 'text-muted-foreground'
  if (change.startsWith('+')) return 'text-emerald-400'
  if (change.startsWith('-')) return 'text-red-400'
  return 'text-muted-foreground'
}

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

function safeWrite(key: string, value: unknown) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch { /* quota exceeded or similar */ }
}

function formatTimestamp(ts?: string | null): string {
  if (!ts) return 'N/A'
  try {
    return new Date(ts).toLocaleString()
  } catch {
    return ts
  }
}

// ---------------------------------------------------------------------------
// Sub-Components
// ---------------------------------------------------------------------------

function StockTickerCard({ ticker, onRemove }: { ticker: string; onRemove: () => void }) {
  return (
    <div className="relative flex items-center justify-between border border-border rounded-sm bg-card p-3 group">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-base tracking-wide text-foreground">{ticker}</span>
        <span className="flex items-center gap-1 text-xs text-emerald-400">
          <Activity className="h-3 w-3" />
          Tracking
        </span>
      </div>
      <button onClick={onRemove} className="text-muted-foreground hover:text-destructive transition-colors p-1 rounded-sm" aria-label={`Remove ${ticker}`}>
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

function StockAnalysisCard({ stock }: { stock: StockAnalysis }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <Card className="border border-border bg-card">
      <CardHeader className="p-4 pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-bold text-lg text-foreground">{stock?.ticker ?? 'N/A'}</span>
            <span className="text-sm text-muted-foreground">{stock?.company_name ?? ''}</span>
          </div>
          <Badge className={`text-xs border ${getSentimentBg(stock?.sentiment)}`}>
            <span className="flex items-center gap-1">{getSentimentIcon(stock?.sentiment)} {stock?.sentiment ?? 'N/A'}</span>
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="p-4 pt-0 space-y-2">
        <div className="flex items-center gap-4 text-sm">
          <span className="text-foreground">Price: <span className="font-semibold">{stock?.current_price ?? 'N/A'}</span></span>
          <span className={`font-medium ${getPriceChangeColor(stock?.price_change)}`}>{stock?.price_change ?? 'N/A'}</span>
          {stock?.analyst_rating && (
            <Badge variant="outline" className="text-xs">{stock.analyst_rating}</Badge>
          )}
        </div>
        <div className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">News: </span>
          {stock?.key_news ?? 'No news available.'}
        </div>
        {stock?.recommendation && (
          <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-1 text-xs text-primary hover:underline">
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            {expanded ? 'Hide' : 'Show'} Recommendation
          </button>
        )}
        {expanded && stock?.recommendation && (
          <div className="text-sm bg-secondary/50 rounded-sm p-2 border border-border">
            {renderMarkdown(stock.recommendation)}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ExecutionLogRow({ log }: { log: ExecutionLog }) {
  return (
    <div className="flex items-center gap-3 py-2 border-b border-border last:border-b-0 text-sm">
      {log.success ? <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0" /> : <XCircle className="h-4 w-4 text-red-400 flex-shrink-0" />}
      <span className="text-muted-foreground text-xs flex-shrink-0">{formatTimestamp(log?.executed_at)}</span>
      <span className={`text-xs ${log.success ? 'text-emerald-400' : 'text-red-400'}`}>{log.success ? 'Success' : 'Failed'}</span>
      {log?.error_message && <span className="text-xs text-red-400 truncate">{log.error_message}</span>}
    </div>
  )
}

function HistoryItem({ result, onSelect }: { result: AnalysisResult; onSelect: () => void }) {
  const stockCount = Array.isArray(result?.data?.stocks_analyzed) ? result.data.stocks_analyzed.length : 0
  return (
    <button onClick={onSelect} className="w-full text-left p-3 border border-border rounded-sm bg-card hover:bg-secondary/40 transition-colors">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-muted-foreground">{formatTimestamp(result?.timestamp)}</span>
        <Badge variant="outline" className="text-xs">{stockCount} stocks</Badge>
      </div>
      <p className="text-xs text-foreground truncate">{result?.data?.analysis_date ? `Analysis: ${result.data.analysis_date}` : 'Analysis Result'}</p>
    </button>
  )
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------
export default function Page() {
  // -- Persisted State --
  const [stocks, setStocks] = useState<string[]>([])
  const [email, setEmail] = useState('')
  const [deliveryTime, setDeliveryTime] = useState<DeliveryTime>({ hour: '7', minute: '00', period: 'AM' })
  const [timezone, setTimezone] = useState('America/New_York')
  const [analysisHistory, setAnalysisHistory] = useState<AnalysisResult[]>([])

  // -- UI State --
  const [newTicker, setNewTicker] = useState('')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [latestResult, setLatestResult] = useState<AgentResponse | null>(null)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [configSaved, setConfigSaved] = useState(false)
  const [configError, setConfigError] = useState<string | null>(null)
  const [showSample, setShowSample] = useState(false)
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [tickerError, setTickerError] = useState<string | null>(null)

  // -- Schedule State --
  const [schedule, setSchedule] = useState<Schedule | null>(null)
  const [scheduleLoading, setScheduleLoading] = useState(false)
  const [scheduleLogs, setScheduleLogs] = useState<ExecutionLog[]>([])
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [scheduleActionMsg, setScheduleActionMsg] = useState<string | null>(null)
  const [triggerLoading, setTriggerLoading] = useState(false)
  const [toggleLoading, setToggleLoading] = useState(false)

  // -- Hydration flag --
  const [mounted, setMounted] = useState(false)

  // -- Load from localStorage on mount --
  useEffect(() => {
    setStocks(safeRead<string[]>(LS_KEYS.stocks, []))
    setEmail(safeRead<string>(LS_KEYS.email, ''))
    setDeliveryTime(safeRead<DeliveryTime>(LS_KEYS.time, { hour: '7', minute: '00', period: 'AM' }))
    setTimezone(safeRead<string>(LS_KEYS.timezone, 'America/New_York'))
    setAnalysisHistory(safeRead<AnalysisResult[]>(LS_KEYS.history, []))
    setMounted(true)
  }, [])

  // -- Persist on change --
  useEffect(() => { if (mounted) safeWrite(LS_KEYS.stocks, stocks) }, [stocks, mounted])
  useEffect(() => { if (mounted) safeWrite(LS_KEYS.email, email) }, [email, mounted])
  useEffect(() => { if (mounted) safeWrite(LS_KEYS.time, deliveryTime) }, [deliveryTime, mounted])
  useEffect(() => { if (mounted) safeWrite(LS_KEYS.timezone, timezone) }, [timezone, mounted])
  useEffect(() => { if (mounted) safeWrite(LS_KEYS.history, analysisHistory) }, [analysisHistory, mounted])

  // -- Load schedule info --
  const fetchScheduleInfo = useCallback(async () => {
    setScheduleLoading(true)
    setScheduleError(null)
    try {
      const res = await getSchedule(SCHEDULE_ID)
      if (res.success && res.schedule) {
        setSchedule(res.schedule)
      } else {
        setScheduleError(res.error ?? 'Could not load schedule')
      }
    } catch {
      setScheduleError('Failed to fetch schedule')
    }
    try {
      const logsRes = await getScheduleLogs(SCHEDULE_ID, { limit: 10 })
      if (logsRes.success) {
        setScheduleLogs(logsRes.executions)
      }
    } catch { /* ignore log fetch failure */ }
    setScheduleLoading(false)
  }, [])

  useEffect(() => {
    fetchScheduleInfo()
  }, [fetchScheduleInfo])

  // -- Add stock --
  const handleAddStock = () => {
    const t = newTicker.trim().toUpperCase()
    if (!t) return
    if (!/^[A-Z]{1,5}$/.test(t)) {
      setTickerError('Ticker must be 1-5 uppercase letters')
      return
    }
    if (stocks.includes(t)) {
      setTickerError(`${t} is already in your watchlist`)
      return
    }
    setStocks(prev => [...prev, t])
    setNewTicker('')
    setTickerError(null)
  }

  const handleRemoveStock = (ticker: string) => {
    setStocks(prev => prev.filter(s => s !== ticker))
  }

  // -- Save configuration --
  const handleSaveConfig = () => {
    setConfigError(null)
    setConfigSaved(false)
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setConfigError('Please enter a valid email address')
      return
    }
    setConfigSaved(true)
    setTimeout(() => setConfigSaved(false), 3000)
  }

  // -- Run analysis --
  const handleRunAnalysis = async () => {
    const currentStocks = showSample ? SAMPLE_STOCKS : stocks
    if (currentStocks.length === 0) {
      setAnalysisError('Add at least one stock to your watchlist before running analysis.')
      return
    }
    setIsAnalyzing(true)
    setAnalysisError(null)
    setLatestResult(null)
    setActiveAgentId(AGENT_ID)

    try {
      const emailTarget = showSample ? 'investor@example.com' : email
      const message = `Analyze the following portfolio stocks${emailTarget ? ` and send the morning briefing email to ${emailTarget}` : ''}: ${currentStocks.join(', ')}.`
      const result = await callAIAgent(message, AGENT_ID)

      if (result && result.success && result.response) {
        let parsed: AgentResponse | null = null

        // Try multiple access patterns
        const rawResult = result.response?.result
        if (rawResult && typeof rawResult === 'object' && !Array.isArray(rawResult)) {
          // Check if it already has the expected shape
          if (rawResult.stocks_analyzed || rawResult.analysis_date || rawResult.market_overview) {
            parsed = rawResult as AgentResponse
          } else {
            // Try parsing through parseLLMJson
            const deepParsed = parseLLMJson(rawResult)
            if (deepParsed && typeof deepParsed === 'object' && !deepParsed.error) {
              parsed = deepParsed as AgentResponse
            }
          }
        }

        if (!parsed && rawResult && typeof rawResult === 'string') {
          const jsonParsed = parseLLMJson(rawResult)
          if (jsonParsed && typeof jsonParsed === 'object' && !jsonParsed.error) {
            parsed = jsonParsed as AgentResponse
          }
        }

        if (!parsed) {
          // Fallback: try the whole response object
          const fullParsed = parseLLMJson(result.response)
          if (fullParsed && typeof fullParsed === 'object' && !fullParsed.error) {
            parsed = fullParsed as AgentResponse
          }
        }

        if (!parsed) {
          // Final fallback: try raw_response
          if (result.raw_response) {
            const rawParsed = parseLLMJson(result.raw_response)
            if (rawParsed && typeof rawParsed === 'object' && !rawParsed.error) {
              parsed = rawParsed as AgentResponse
            }
          }
        }

        if (parsed) {
          setLatestResult(parsed)
          // Save to history
          const historyEntry: AnalysisResult = {
            id: `analysis-${Date.now()}`,
            timestamp: new Date().toISOString(),
            data: parsed,
          }
          setAnalysisHistory(prev => [historyEntry, ...prev].slice(0, 20))
        } else {
          // If we have any text response at all, show it
          const textMsg = result.response?.message ?? result.response?.result?.text ?? ''
          if (textMsg) {
            setLatestResult({ executive_summary: String(textMsg) })
          } else {
            setAnalysisError('Received an unexpected response format. Please try again.')
          }
        }
      } else {
        setAnalysisError(result?.error ?? 'Analysis failed. Please try again.')
      }
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'An unexpected error occurred.')
    } finally {
      setIsAnalyzing(false)
      setActiveAgentId(null)
    }
  }

  // -- Schedule actions --
  const handleToggleSchedule = async () => {
    if (!schedule) return
    setToggleLoading(true)
    setScheduleActionMsg(null)
    try {
      const res = schedule.is_active
        ? await pauseSchedule(SCHEDULE_ID)
        : await resumeSchedule(SCHEDULE_ID)
      if (res.success) {
        setScheduleActionMsg(schedule.is_active ? 'Schedule paused' : 'Schedule resumed')
        await fetchScheduleInfo()
      } else {
        setScheduleActionMsg(res.error ?? 'Failed to toggle schedule')
      }
    } catch {
      setScheduleActionMsg('Failed to toggle schedule')
    }
    setToggleLoading(false)
    setTimeout(() => setScheduleActionMsg(null), 3000)
  }

  const handleTriggerNow = async () => {
    setTriggerLoading(true)
    setScheduleActionMsg(null)
    try {
      const res = await triggerScheduleNow(SCHEDULE_ID)
      if (res.success) {
        setScheduleActionMsg('Schedule triggered! Analysis will run shortly.')
        setTimeout(() => fetchScheduleInfo(), 5000)
      } else {
        setScheduleActionMsg(res.error ?? 'Failed to trigger schedule')
      }
    } catch {
      setScheduleActionMsg('Failed to trigger schedule')
    }
    setTriggerLoading(false)
    setTimeout(() => setScheduleActionMsg(null), 5000)
  }

  // -- Sample data toggle effect --
  useEffect(() => {
    if (showSample) {
      setLatestResult(SAMPLE_RESULT.data)
    } else {
      setLatestResult(null)
    }
  }, [showSample])

  // -- Determine display data --
  const displayStocks = showSample ? SAMPLE_STOCKS : stocks
  const displayResult = latestResult
  const selectedHistory = analysisHistory.find(h => h.id === selectedHistoryId)

  if (!mounted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="max-w-[1440px] mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BarChart3 className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-lg font-semibold tracking-tight leading-tight">Stock Portfolio Analysis Assistant</h1>
              <p className="text-xs text-muted-foreground">Automated daily briefings powered by AI</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {schedule && (
              <Badge variant="outline" className={`text-xs ${schedule.is_active ? 'border-emerald-500/40 text-emerald-400' : 'border-amber-500/40 text-amber-400'}`}>
                <span className={`inline-block h-1.5 w-1.5 rounded-full mr-1.5 ${schedule.is_active ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                {schedule.is_active ? 'Schedule Active' : 'Schedule Paused'}
              </Badge>
            )}
            <div className="flex items-center gap-2">
              <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground">Sample Data</Label>
              <Switch id="sample-toggle" checked={showSample} onCheckedChange={setShowSample} />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-[1440px] mx-auto px-4 py-4">
        <div className="flex gap-4 flex-col lg:flex-row">
          {/* Left Column - 70% */}
          <div className="flex-1 lg:w-[70%] space-y-4">

            {/* Portfolio Watchlist */}
            <Card className="border border-border bg-card">
              <CardHeader className="p-4 pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary" />
                    Portfolio Watchlist
                  </CardTitle>
                  <span className="text-xs text-muted-foreground">{displayStocks.length} stocks</span>
                </div>
              </CardHeader>
              <CardContent className="p-4 pt-2">
                {displayStocks.length === 0 ? (
                  <div className="text-center py-6">
                    <BarChart3 className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">No stocks in your watchlist.</p>
                    <p className="text-xs text-muted-foreground mt-1">Add your first stock ticker below to get started.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 mb-3">
                    {displayStocks.map(ticker => (
                      <StockTickerCard key={ticker} ticker={ticker} onRemove={() => handleRemoveStock(ticker)} />
                    ))}
                  </div>
                )}
                {!showSample && (
                  <div className="flex gap-2 items-start">
                    <div className="flex-1">
                      <Input
                        placeholder="Enter ticker (e.g. AAPL)"
                        value={newTicker}
                        onChange={e => { setNewTicker(e.target.value.toUpperCase()); setTickerError(null) }}
                        onKeyDown={e => { if (e.key === 'Enter') handleAddStock() }}
                        className="bg-input border-border text-sm uppercase"
                        maxLength={5}
                      />
                      {tickerError && <p className="text-xs text-destructive mt-1">{tickerError}</p>}
                    </div>
                    <Button size="sm" onClick={handleAddStock} className="flex items-center gap-1">
                      <Plus className="h-4 w-4" /> Add
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Delivery Settings + Schedule Status Tabs */}
            <Tabs defaultValue="settings" className="w-full">
              <TabsList className="w-full">
                <TabsTrigger value="settings" className="flex-1 text-xs flex items-center gap-1">
                  <Settings className="h-3.5 w-3.5" /> Delivery Settings
                </TabsTrigger>
                <TabsTrigger value="schedule" className="flex-1 text-xs flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" /> Schedule Status
                </TabsTrigger>
              </TabsList>

              {/* Delivery Settings Tab */}
              <TabsContent value="settings">
                <Card className="border border-border bg-card">
                  <CardContent className="p-4 space-y-4">
                    <div>
                      <Label className="text-xs font-medium mb-1.5 block">Email Address</Label>
                      <div className="flex items-center gap-2">
                        <Mail className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                        <Input
                          type="email"
                          placeholder="your@email.com"
                          value={showSample ? 'investor@example.com' : email}
                          onChange={e => setEmail(e.target.value)}
                          disabled={showSample}
                          className="bg-input border-border text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <Label className="text-xs font-medium mb-1.5 block">Hour</Label>
                        <Select value={showSample ? '7' : deliveryTime.hour} onValueChange={v => setDeliveryTime(prev => ({ ...prev, hour: v }))}>
                          <SelectTrigger className="bg-input border-border text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 12 }, (_, i) => i + 1).map(h => (
                              <SelectItem key={h} value={String(h)}>{h}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs font-medium mb-1.5 block">Minute</Label>
                        <Select value={showSample ? '00' : deliveryTime.minute} onValueChange={v => setDeliveryTime(prev => ({ ...prev, minute: v }))}>
                          <SelectTrigger className="bg-input border-border text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {['00', '15', '30', '45'].map(m => (
                              <SelectItem key={m} value={m}>{m}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs font-medium mb-1.5 block">AM / PM</Label>
                        <Select value={showSample ? 'AM' : deliveryTime.period} onValueChange={v => setDeliveryTime(prev => ({ ...prev, period: v }))}>
                          <SelectTrigger className="bg-input border-border text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="AM">AM</SelectItem>
                            <SelectItem value="PM">PM</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs font-medium mb-1.5 block">Timezone</Label>
                      <Select value={showSample ? 'America/New_York' : timezone} onValueChange={setTimezone}>
                        <SelectTrigger className="bg-input border-border text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {TIMEZONES.map(tz => (
                            <SelectItem key={tz} value={tz}>{tz.replace(/_/g, ' ')}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button onClick={handleSaveConfig} disabled={showSample} className="w-full">
                      Save Configuration
                    </Button>
                    {configSaved && (
                      <div className="flex items-center gap-2 text-xs text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Configuration saved successfully
                      </div>
                    )}
                    {configError && (
                      <div className="flex items-center gap-2 text-xs text-destructive">
                        <AlertCircle className="h-3.5 w-3.5" /> {configError}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Schedule Status Tab */}
              <TabsContent value="schedule">
                <Card className="border border-border bg-card">
                  <CardContent className="p-4 space-y-4">
                    {scheduleLoading && !schedule ? (
                      <div className="flex items-center justify-center py-6">
                        <Loader2 className="h-5 w-5 animate-spin text-primary" />
                        <span className="ml-2 text-sm text-muted-foreground">Loading schedule...</span>
                      </div>
                    ) : scheduleError && !schedule ? (
                      <div className="flex items-center gap-2 text-sm text-destructive py-4">
                        <AlertCircle className="h-4 w-4" /> {scheduleError}
                        <Button variant="outline" size="sm" onClick={fetchScheduleInfo} className="ml-auto">
                          <RefreshCw className="h-3.5 w-3.5 mr-1" /> Retry
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <Clock className="h-4 w-4 text-primary" />
                              <span className="text-sm font-medium">Daily Analysis Schedule</span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {schedule?.cron_expression ? cronToHuman(schedule.cron_expression) : 'Every day at 7:00'} ({schedule?.timezone ?? 'America/New_York'})
                            </p>
                          </div>
                          <Badge variant="outline" className={`text-xs ${schedule?.is_active ? 'border-emerald-500/40 text-emerald-400' : 'border-amber-500/40 text-amber-400'}`}>
                            {schedule?.is_active ? 'Active' : 'Paused'}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="bg-secondary/40 rounded-sm p-2.5 border border-border">
                            <span className="text-muted-foreground block mb-0.5">Next Run</span>
                            <span className="text-foreground font-medium">{formatTimestamp(schedule?.next_run_time)}</span>
                          </div>
                          <div className="bg-secondary/40 rounded-sm p-2.5 border border-border">
                            <span className="text-muted-foreground block mb-0.5">Last Run</span>
                            <span className="text-foreground font-medium">{formatTimestamp(schedule?.last_run_at)}</span>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleToggleSchedule}
                            disabled={toggleLoading || !schedule}
                            className="flex-1"
                          >
                            {toggleLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : schedule?.is_active ? <Pause className="h-3.5 w-3.5 mr-1" /> : <Play className="h-3.5 w-3.5 mr-1" />}
                            {schedule?.is_active ? 'Pause' : 'Resume'}
                          </Button>
                          <Button
                            size="sm"
                            onClick={handleTriggerNow}
                            disabled={triggerLoading}
                            className="flex-1"
                          >
                            {triggerLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Zap className="h-3.5 w-3.5 mr-1" />}
                            Run Now
                          </Button>
                          <Button variant="outline" size="sm" onClick={fetchScheduleInfo} disabled={scheduleLoading}>
                            <RefreshCw className={`h-3.5 w-3.5 ${scheduleLoading ? 'animate-spin' : ''}`} />
                          </Button>
                        </div>

                        {scheduleActionMsg && (
                          <div className="flex items-center gap-2 text-xs text-primary">
                            <CheckCircle2 className="h-3.5 w-3.5" /> {scheduleActionMsg}
                          </div>
                        )}

                        {/* Execution Logs */}
                        <Separator />
                        <div>
                          <h4 className="text-xs font-medium mb-2 flex items-center gap-1.5">
                            <History className="h-3.5 w-3.5 text-muted-foreground" /> Recent Executions
                          </h4>
                          {scheduleLogs.length === 0 ? (
                            <p className="text-xs text-muted-foreground py-2">No execution logs available.</p>
                          ) : (
                            <ScrollArea className="h-[160px]">
                              <div className="space-y-0">
                                {scheduleLogs.map(log => (
                                  <ExecutionLogRow key={log.id} log={log} />
                                ))}
                              </div>
                            </ScrollArea>
                          )}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>

            {/* Manual Analysis */}
            <Card className="border border-border bg-card">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Zap className="h-4 w-4 text-primary" />
                  Manual Analysis
                </CardTitle>
                <CardDescription className="text-xs">
                  Run a live analysis of your portfolio using AI-powered research.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-2">
                <Button
                  onClick={handleRunAnalysis}
                  disabled={isAnalyzing || (displayStocks.length === 0)}
                  className="w-full mb-3"
                >
                  {isAnalyzing ? (
                    <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Analyzing Portfolio...</>
                  ) : (
                    <><Play className="h-4 w-4 mr-2" /> Run Analysis Now</>
                  )}
                </Button>

                {analysisError && (
                  <div className="flex items-center gap-2 text-sm text-destructive mb-3 p-2 bg-destructive/10 rounded-sm border border-destructive/20">
                    <AlertCircle className="h-4 w-4 flex-shrink-0" /> {analysisError}
                  </div>
                )}

                {/* Analysis Results */}
                {displayResult && (
                  <div className="space-y-4">
                    {/* Market Overview */}
                    {displayResult.market_overview && (
                      <div className="bg-secondary/30 rounded-sm p-3 border border-border">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Market Overview</h4>
                        <div className="text-sm text-foreground">{renderMarkdown(displayResult.market_overview)}</div>
                      </div>
                    )}

                    {/* Analysis Date & Email Status */}
                    <div className="flex items-center gap-3 text-xs">
                      {displayResult.analysis_date && (
                        <Badge variant="outline" className="text-xs">
                          <Calendar className="h-3 w-3 mr-1" /> {displayResult.analysis_date}
                        </Badge>
                      )}
                      {displayResult.email_sent !== undefined && (
                        <Badge variant="outline" className={`text-xs ${displayResult.email_sent ? 'border-emerald-500/40 text-emerald-400' : 'border-muted text-muted-foreground'}`}>
                          <Mail className="h-3 w-3 mr-1" /> {displayResult.email_sent ? `Sent to ${displayResult.email_recipient ?? 'recipient'}` : 'Email not sent'}
                        </Badge>
                      )}
                    </div>

                    {/* Stock Cards */}
                    {Array.isArray(displayResult?.stocks_analyzed) && displayResult.stocks_analyzed.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Individual Stock Analysis</h4>
                        <div className="space-y-2">
                          {displayResult.stocks_analyzed.map((stock, idx) => (
                            <StockAnalysisCard key={stock?.ticker ?? idx} stock={stock} />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Executive Summary */}
                    {displayResult.executive_summary && (
                      <div className="bg-primary/5 rounded-sm p-3 border border-primary/20">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-primary mb-2">Executive Summary</h4>
                        <div className="text-sm text-foreground">{renderMarkdown(displayResult.executive_summary)}</div>
                      </div>
                    )}
                  </div>
                )}

                {/* Empty state when no result */}
                {!displayResult && !isAnalyzing && !analysisError && (
                  <div className="text-center py-4">
                    <p className="text-xs text-muted-foreground">
                      Click "Run Analysis Now" to get a live AI-powered briefing of your portfolio.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Sidebar - 30% */}
          <div className="lg:w-[30%] space-y-4">
            {/* Analysis History */}
            <Card className="border border-border bg-card">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <History className="h-4 w-4 text-primary" />
                  Analysis History
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-2">
                {analysisHistory.length === 0 ? (
                  <div className="text-center py-6">
                    <History className="h-6 w-6 text-muted-foreground mx-auto mb-2" />
                    <p className="text-xs text-muted-foreground">No analysis history yet.</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Run an analysis to see results here.</p>
                  </div>
                ) : (
                  <ScrollArea className="h-[320px]">
                    <div className="space-y-2 pr-2">
                      {analysisHistory.map(result => (
                        <HistoryItem
                          key={result.id}
                          result={result}
                          onSelect={() => setSelectedHistoryId(selectedHistoryId === result.id ? null : result.id)}
                        />
                      ))}
                    </div>
                  </ScrollArea>
                )}
              </CardContent>
            </Card>

            {/* Selected History Detail */}
            {selectedHistory && (
              <Card className="border border-border bg-card">
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-semibold">Analysis Detail</CardTitle>
                    <button onClick={() => setSelectedHistoryId(null)} className="text-muted-foreground hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <CardDescription className="text-xs">{formatTimestamp(selectedHistory.timestamp)}</CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <ScrollArea className="h-[300px]">
                    <div className="space-y-3 pr-2">
                      {selectedHistory.data?.analysis_date && (
                        <div className="text-xs">
                          <span className="text-muted-foreground">Date: </span>
                          <span className="text-foreground">{selectedHistory.data.analysis_date}</span>
                        </div>
                      )}
                      {selectedHistory.data?.market_overview && (
                        <div>
                          <h5 className="text-xs font-semibold text-muted-foreground uppercase mb-1">Market Overview</h5>
                          <div className="text-xs text-foreground">{renderMarkdown(selectedHistory.data.market_overview)}</div>
                        </div>
                      )}
                      {Array.isArray(selectedHistory.data?.stocks_analyzed) && selectedHistory.data.stocks_analyzed.map((s, i) => (
                        <div key={s?.ticker ?? i} className="border border-border rounded-sm p-2 bg-secondary/20">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-semibold text-xs">{s?.ticker}</span>
                            <span className={`text-xs ${getSentimentColor(s?.sentiment)}`}>{s?.sentiment}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">{s?.current_price} | {s?.price_change}</p>
                          {s?.key_news && <p className="text-xs mt-1">{s.key_news}</p>}
                        </div>
                      ))}
                      {selectedHistory.data?.executive_summary && (
                        <div>
                          <h5 className="text-xs font-semibold text-muted-foreground uppercase mb-1">Summary</h5>
                          <div className="text-xs">{renderMarkdown(selectedHistory.data.executive_summary)}</div>
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>
            )}

            {/* Agent Info */}
            <Card className="border border-border bg-card">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Zap className="h-4 w-4 text-primary" />
                  Agent Info
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between py-1.5 border-b border-border">
                    <span className="text-muted-foreground">Agent</span>
                    <span className="text-foreground font-medium">Stock Analysis Agent</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border">
                    <span className="text-muted-foreground">Model</span>
                    <span className="text-foreground">Perplexity Sonar Pro</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border">
                    <span className="text-muted-foreground">Tool</span>
                    <span className="text-foreground">Gmail (Send Email)</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border">
                    <span className="text-muted-foreground">Schedule</span>
                    <span className="text-foreground">Daily at 7:00 AM ET</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-muted-foreground">Status</span>
                    <span className="flex items-center gap-1.5">
                      <span className={`inline-block h-1.5 w-1.5 rounded-full ${activeAgentId === AGENT_ID ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`} />
                      <span className="text-foreground">{activeAgentId === AGENT_ID ? 'Processing...' : 'Ready'}</span>
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}

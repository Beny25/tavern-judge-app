import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from 'genlayer-js'
import { studionet } from 'genlayer-js/chains'
import { tr, TOUR_ID, HOW_ID, LIMITS_ID, CATEGORIES_ID, CLAIM_TEMPLATES_ID, EVIDENCE_TEMPLATES_ID, HOW_EN, LIMITS_EN, type Lang } from './i18n'
import { descriptionOptions } from './descriptionTemplates'
import { detectChallengeKind, counterTemplates, counterDescriptionOptions, KIND_LABELS } from './counterTemplates'
import { createTavernMusic, type TavernMusic } from './music'
import { findPlaceholders, missingReceiptFields, composeReceiptEvidence, fillEvidenceBlanks, syncEvidenceField, blankFieldFor, emptyAutoFills, todayLocalISO, type ReceiptFields, type AutoFills, type FillField } from './validation'

const CONTRACT = '0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9' as const // v3 casual+public+direct; v2 archive 0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486, v1 0xC8eFc9b29438CE4574136447d5366CFd109435a2
const ZERO = '0x0000000000000000000000000000000000000000'
const EXPLORER = 'https://explorer-studio.genlayer.com'
const CHAIN_HEX = '0xf22f' // 61999 (was 0xf23f=62015 — wrong chain, wallet silently rejected txs)
const STUDIO_FAUCET = 'https://studio.genlayer.com' // StudioNet faucet is built-in: 💧 button in the Studio account selector (docs.genlayer.com/developers/networks)
const RPC = 'https://studio.genlayer.com/api'
// Reown (WalletConnect) project ID — same public frontend identifier as
// Bandit Tavern Launchpad / GM Ritual. Public by design, ships in bundle.
// NOTE: cloud.reown.com allowed domains should include tavern-judge.vercel.app.
const WC_PROJECT_ID = '5194488ab401df6dd9c95f1e360d29b4'

type CaseT = {
  case_id: number; party_a: string; party_b: string; title: string
  claim_a: string; evidence_a: string; claim_b: string; evidence_b: string
  stake: string; created_at: number; deadline: number; status: string
  verdict: string; confidence: number; reasoning: string; payout_status: string; is_public?: boolean; is_casual?: boolean
}

const readClient: any = createClient({ chain: studionet as any })
const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '—')
const fmtGen = (wei: string | bigint) => {
  const v = BigInt(wei || '0'); const whole = v / 10n ** 18n; const frac = (v % 10n ** 18n).toString().padStart(18, '0').replace(/0+$/, '')
  return frac ? `${whole}.${frac.slice(0, 6)}` : `${whole}`
}
const parseGen = (s: string): bigint => {
  const [w, f = ''] = s.trim().split('.'); if (!/^\d+$/.test(w) || (f && !/^\d+$/.test(f))) throw new Error('Enter a valid GEN amount')
  return BigInt(w) * 10n ** 18n + BigInt((f + '000000000000000000').slice(0, 18) || '0')
}
const timeLeft = (deadline: number) => {
  const s = deadline - Math.floor(Date.now() / 1000)
  if (s <= 0) return 'deadline passed'
  if (s < 3600) return `${Math.ceil(s / 60)}m left`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m left`
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h left`
}
const normCase = (r: any): CaseT => ({ ...r, case_id: Number(r.case_id), created_at: Number(r.created_at), deadline: Number(r.deadline), confidence: Number(r.confidence), stake: String(r.stake) })
const copyText = async (text: string) => { try { await navigator.clipboard.writeText(text); return true } catch { return false } }
const statusLabel = (lang: Lang, st: string) => tr(lang, ({ OPEN: '⏳ Awaiting opponent', READY: '⚖️ Ready to settle', SETTLED: '🎓 Settled', REFUNDED: '↩️ Refunded', EXPIRED: '🍂 Expired (casual)' } as Record<string,string>)[st] || st)
const isZero = (a?: string) => !a || a.toLowerCase() === ZERO
const isPublicOpen = (c: CaseT) => c.status === 'OPEN' && isZero(c.party_b)

function RefreshButton({ lang, state, onClick, className }: { lang: Lang; state: 'idle'|'loading'|'ok'|'err'; onClick: () => void; className?: string }) {
  const t = (en: string) => tr(lang, en)
  const icon = state === 'ok' ? '✓' : state === 'err' ? '⚠' : '↻'
  const label = state === 'loading' ? t('Refreshing…') : state === 'ok' ? t('Up to date') : state === 'err' ? t('Refresh failed') : t('Refresh')
  return (
    <button className={`refresh ${state} ${className || ''}`} onClick={onClick} disabled={state === 'loading'} aria-busy={state === 'loading'} aria-live="polite">
      <span className={`refreshIcon${state === 'loading' ? ' spinning' : ''}`} aria-hidden="true">{icon}</span> {label}
    </button>
  )
}

export default function App() {
  const [cases, setCases] = useState<CaseT[]>(() => { try { return JSON.parse(localStorage.getItem('tavern-judge-app:cases-v3') || '[]') } catch { return [] } })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [account, setAccount] = useState<string>('')
  const [tab, setTab] = useState<'cases' | 'open' | 'how'>('cases')
  const [selected, setSelected] = useState<number | null>(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string; hash?: string } | null>(null)
  const [balance, setBalance] = useState<bigint | null>(null)
  const [claiming, setClaiming] = useState(false)
  const [total, setTotal] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [refreshState, setRefreshState] = useState<'idle'|'loading'|'ok'|'err'>('idle')
  const [lastUpdated, setLastUpdated] = useState<Date|null>(null)
  const refreshTimer = useRef<number|undefined>(undefined)
  const [filter, setFilter] = useState<'all' | 'mine' | 'open' | 'ready' | 'settled'>('all')
  const [openMode, setOpenMode] = useState<'casual' | 'public' | 'named'>('casual')
  const [musicOn, setMusicOn] = useState(false)
  const [faucetOpen, setFaucetOpen] = useState(false)
  const [lang, setLang] = useState<Lang>(() => { try { return (localStorage.getItem('tja:lang') as Lang) || (navigator.language?.startsWith('id') ? 'id' : 'en') } catch { return 'en' } })
  const [theme, setTheme] = useState<'day'|'night'>(() => { try { return (localStorage.getItem('tja:theme') as any) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day') } catch { return 'day' } })
  const t = (en: string) => tr(lang, en)
  useEffect(() => { try { localStorage.setItem('tja:lang', lang) } catch {}; document.documentElement.lang = lang === 'id' ? 'id' : 'en' }, [lang])
  useEffect(() => { try { localStorage.setItem('tja:theme', theme) } catch {}; document.documentElement.dataset.theme = theme }, [theme])
  const faucetRef = useRef<HTMLDivElement>(null)
  const [tourOpen, setTourOpen] = useState(() => { try { return !localStorage.getItem('tavern-judge-app:tour-hide') } catch { return false } })
  const contentRef = useRef<HTMLDivElement>(null)
  // Bottom nav / tabs must also bring the section into view — the tab
  // content sits below the hero, so a bare setTab looked like a dead
  // button on mobile (Beny report 10 Dec).
  const goTab = (k: 'cases' | 'open' | 'how') => {
    setTab(k); setSelected(null)
    requestAnimationFrame(() => contentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  // Beny 10 Dec: checkbox "Don't show again" — checked = hidden on
  // future opens; unchecked = tour shows every open. Always reopenable
  // via the tour bar and the How section (bottom nav 🍻 How).
  const closeTour = (dontShowAgain = false) => {
    setTourOpen(false)
    try { dontShowAgain ? localStorage.setItem('tavern-judge-app:tour-hide', '1') : localStorage.removeItem('tavern-judge-app:tour-hide') } catch {}
  }
  const musicRef = useRef<TavernMusic | null>(null)
  const providerRef = useRef<any>(null) // injected (desktop) or WalletConnect (mobile browser)
  const wcRef = useRef<any>(null)
  const noticeTimer = useRef<number | undefined>(undefined)

  // Faucet dropdown (top-bar 💧): close on outside tap/click or Escape.
  useEffect(() => {
    if (!faucetOpen) return
    const onPointerDown = (e: PointerEvent) => { if (!faucetRef.current?.contains(e.target as Node)) setFaucetOpen(false) }
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setFaucetOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown) }
  }, [faucetOpen])

  const showNotice = (kind: 'ok' | 'err', text: string, hash?: string) => {
    setNotice({ kind, text, hash }); window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 15000)
  }

  // Tavern ambience (procedural WebAudio, see music.ts). Default OFF so
  // first-time visitors/judges are never startled; starts only on the
  // toggle tap. Preference persists: if it was on, it resumes on the
  // first tap/click/keypress (autoplay policy), and pauses while the
  // tab is hidden.
  const startMusic = useCallback(() => {
    if (musicRef.current) return true
    const music = createTavernMusic()
    if (!music) { showNotice('err', 'WebAudio not available in this browser.'); return false }
    musicRef.current = music; setMusicOn(true); return true
  }, [])
  const stopMusic = useCallback(() => {
    musicRef.current?.stop(); musicRef.current = null; setMusicOn(false)
  }, [])
  const toggleMusic = () => {
    if (musicRef.current) {
      stopMusic()
      try { localStorage.setItem('tja:music', 'off') } catch {}
    } else if (startMusic()) {
      try { localStorage.setItem('tja:music', 'on') } catch {}
    }
  }
  useEffect(() => {
    let pref: string | null = null
    try { pref = localStorage.getItem('tja:music') } catch {}
    if (pref !== 'on') return
    const resume = () => { startMusic() }
    document.addEventListener('pointerdown', resume, { once: true })
    document.addEventListener('keydown', resume, { once: true })
    return () => {
      document.removeEventListener('pointerdown', resume)
      document.removeEventListener('keydown', resume)
    }
  }, [startMusic])
  useEffect(() => {
    const onVisibility = () => {
      if (!musicRef.current) return
      if (document.hidden) musicRef.current.suspend()
      else musicRef.current.resume()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  useEffect(() => () => { musicRef.current?.stop(); musicRef.current = null }, [])

  const load = useCallback(async () => {
    try {
      const count: any = await readClient.readContract({ address: CONTRACT, functionName: 'get_case_count', args: [] })
      const totalCount = Number(count); setTotal(totalCount)
      if (totalCount === 0) { setCases([]); setLoadError(''); setLastUpdated(new Date()); return true }
      const offset = Math.max(0, totalCount - 50)
      const rows: any = await readClient.readContract({ address: CONTRACT, functionName: 'get_cases', args: [BigInt(offset), 50n] })
      const fresh = (rows as any[]).map(normCase)
      setCases((prev) => {
        const byId = new Map(prev.map((c) => [c.case_id, c]))
        fresh.forEach((c) => byId.set(c.case_id, c))
        const merged = [...byId.values()].sort((a, b) => b.case_id - a.case_id)
        try { localStorage.setItem('tavern-judge-app:cases-v3', JSON.stringify(merged)) } catch {}
        return merged
      }); setLoadError(''); setLastUpdated(new Date()); return true
    } catch (e: any) {
      setLoadError('Could not reach StudioNet right now. Showing last known cases — tap Refresh to retry.'); return false
    } finally { setLoading(false) }
  }, [])

  // Manual refresh feedback (Vanilla 15 Dec: button looked dead, no blink).
  // Icon spins + label changes while loading, then a brief ok/err state.
  // Minimum 600ms spin so even instant responses visibly register; data
  // itself is shown as soon as load() resolves, never delayed.
  const manualRefresh = useCallback(async () => {
    if (refreshState === 'loading') return
    window.clearTimeout(refreshTimer.current)
    setRefreshState('loading')
    const started = Date.now()
    const ok = await load()
    const wait = Math.max(0, 600 - (Date.now() - started))
    if (wait) await new Promise((r) => setTimeout(r, wait))
    setRefreshState(ok ? 'ok' : 'err')
    refreshTimer.current = window.setTimeout(() => setRefreshState('idle'), 1500)
  }, [load, refreshState])
  useEffect(() => () => window.clearTimeout(refreshTimer.current), [])

  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  const loadOlder = async () => {
    const oldest = cases.length ? Math.min(...cases.map((c) => c.case_id)) : 0
    if (oldest <= 0) return
    setLoadingOlder(true)
    try {
      const offset = Math.max(0, oldest - 50)
      const rows: any = await readClient.readContract({ address: CONTRACT, functionName: 'get_cases', args: [BigInt(offset), BigInt(oldest - offset)] })
      const older = (rows as any[]).map(normCase)
      setCases((prev) => { const byId = new Map(prev.map((c) => [c.case_id, c])); older.forEach((c) => byId.set(c.case_id, c)); return [...byId.values()].sort((a, b) => b.case_id - a.case_id) })
    } catch { showNotice('err', 'Could not load older cases — try Refresh.') } finally { setLoadingOlder(false) }
  }
  const openDetail = useCallback(async (id: number) => {
    setSelected(id)
    try { const url = new URL(window.location.href); url.searchParams.set('case', String(id)); window.history.replaceState(null, '', url) } catch {}
    try {
      const r: any = await readClient.readContract({ address: CONTRACT, functionName: 'get_case', args: [BigInt(id)] })
      const fresh = normCase(r)
      setCases((prev) => { const byId = new Map(prev.map((c) => [c.case_id, c])); byId.set(id, fresh); return [...byId.values()].sort((a, b) => b.case_id - a.case_id) })
    } catch { /* detail still shows last-known list data */ }
  }, [])
  useEffect(() => { const q = new URLSearchParams(window.location.search).get('case'); if (q !== null && /^\d+$/.test(q)) openDetail(Number(q)) }, [openDetail])
  // WalletConnect provider (mobile Chrome has no injected wallet).
  // Lazy dynamic import so desktop injected flow stays light.
  const initWalletConnect = async (): Promise<any> => {
    if (wcRef.current) return wcRef.current
    const { EthereumProvider } = await import('@walletconnect/ethereum-provider')
    const wc: any = await EthereumProvider.init({
      projectId: WC_PROJECT_ID,
      chains: [61999],
      optionalChains: [61999],
      rpcMap: { 61999: RPC },
      showQrModal: true,
      qrModalOptions: { themeMode: 'dark' },
      optionalMethods: ['wallet_addEthereumChain', 'wallet_switchEthereumChain', 'eth_sendTransaction', 'personal_sign'],
      metadata: {
        name: 'Tavern Judge',
        description: 'Settle it at the tavern — GenLayer StudioNet testnet. Testnet GEN only, no real monetary value.',
        url: 'https://tavern-judge-app.vercel.app',
        icons: ['https://tavern-judge-app.vercel.app/og-image.jpg'],
      },
    })
    wc.on?.('accountsChanged', (a: string[]) => setAccount(a?.[0] || ''))
    wc.on?.('disconnect', () => { if (providerRef.current === wc) { providerRef.current = null; setAccount('') } })
    wcRef.current = wc
    return wc
  }

  useEffect(() => {
    const eth = (window as any).ethereum
    if (eth) {
      providerRef.current = eth
      eth.request?.({ method: 'eth_accounts' }).then((a: string[]) => a?.[0] && setAccount(a[0])).catch(() => {})
      const onAcc = (a: string[]) => setAccount(a?.[0] || '')
      eth.on?.('accountsChanged', onAcc); return () => eth.removeListener?.('accountsChanged', onAcc)
    }
    // No injected wallet (e.g. mobile Chrome): restore a previous
    // WalletConnect session if one exists, without popping the modal.
    let cancelled = false
    initWalletConnect().then(async (wc) => {
      if (cancelled || !wc.session) return
      const accounts: string[] = wc.accounts || []
      if (accounts[0]) { providerRef.current = wc; setAccount(accounts[0]) }
    }).catch(() => { /* connect tap will retry and surface the error */ })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refreshBalance = useCallback(async (addr = account) => {
    if (!addr) { setBalance(null); return }
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [addr, 'latest'] }) })
      const j = await r.json(); if (j.result) setBalance(BigInt(j.result))
    } catch {}
  }, [account])
  useEffect(() => { refreshBalance(); const t = setInterval(() => refreshBalance(), 30000); return () => clearInterval(t) }, [refreshBalance])

  const claimFaucet = async () => {
    let addr = account
    if (!addr) { addr = await connect() || ''; if (!addr) return }
    setClaiming(true)
    try {
      // Same sim_fundAccount RPC the Studio 💧 faucet button calls (docs: dapp-development-workflow).
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sim_fundAccount', params: [addr, 10000000000000000000] }) })
      const j = await r.json()
      if (j.error) throw new Error(j.error.message || 'Faucet claim failed')
      showNotice('ok', '💧 10 test GEN claimed to your wallet. Testnet GEN only — no real monetary value.')
      setTimeout(() => refreshBalance(addr), 2500); setTimeout(() => refreshBalance(addr), 6000)
    } catch (e: any) { showNotice('err', e?.message || 'Faucet claim failed — try the Studio faucet instead.') }
    finally { setClaiming(false) }
  }

  const ensureChain = async (eth: any) => {
    try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] }) }
    catch (e: any) {
      // 4902 = chain unknown (injected). WalletConnect wallets surface
      // different codes/messages, so fall through to add-chain on any
      // switch failure, then switch again; only give up if add fails too.
      try {
        await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN_HEX, chainName: 'GenLayer StudioNet', nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 }, rpcUrls: [RPC], blockExplorerUrls: [EXPLORER] }] })
        await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] }).catch(() => {})
      } catch { throw e }
    }
  }

  const connect = async (): Promise<string> => {
    try {
      let eth = (window as any).ethereum
      let accounts: string[]
      if (eth) {
        accounts = await eth.request({ method: 'eth_requestAccounts' })
      } else {
        // Mobile browser (Chrome/Safari): WalletConnect QR / deep-link
        // into the wallet app — no wallet browser needed.
        showNotice('ok', 'Opening WalletConnect — pick your wallet app…')
        eth = await initWalletConnect()
        accounts = await eth.enable()
      }
      if (!accounts?.[0]) throw new Error('No account returned by wallet')
      providerRef.current = eth
      await ensureChain(eth)
      setAccount(accounts[0]); showNotice('ok', `Connected ${short(accounts[0])} on StudioNet.`); return accounts[0] as string
    } catch (e: any) { showNotice('err', e?.message || 'Wallet connection failed'); return '' }
  }

  const write = async (label: string, functionName: string, args: any[], value = 0n) => {
    let acct = account
    if (!acct || !providerRef.current) { acct = await connect(); if (!acct) return null }
    const eth = providerRef.current
    if (!eth) { showNotice('err', 'Wallet not connected — tap Connect wallet first.'); return null }
    setBusy(`${label}…`)
    try {
      showNotice('ok', `${label}: switching wallet to StudioNet (61999)…`)
      await ensureChain(eth)
      const client: any = createClient({ chain: studionet as any, account: acct as any, provider: eth })
      showNotice('ok', `${label}: estimating fees…`)
      const est = await Promise.race([
        client.estimateTransactionFeesForWrite({ address: CONTRACT, functionName, args, value }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('fee-estimate-timeout')), 20000)),
      ]).catch(async (e: any) => {
        if (e?.message !== 'fee-estimate-timeout') throw e
        showNotice('ok', `${label}: fee estimate slow, using fallback preset…`)
        return client.estimateTransactionFees()
      })
      showNotice('ok', `${label}: check your wallet — signature popup should appear now 👛`)
      const hash = await client.writeContract({ address: CONTRACT, functionName, args, value, fees: { distribution: est.distribution, feeValue: est.feeValue } })
      showNotice('ok', `${label} submitted — waiting for validator decision…`, hash)
      await client.waitForTransactionReceipt({ hash, waitUntil: 'decided', retries: 80, interval: 3000 })
      showNotice('ok', `${label} decided on-chain. Payouts finalize shortly after — dispatched is not the same as paid.`, hash)
      await load(); refreshBalance(acct); return hash
    } catch (e: any) { showNotice('err', e?.shortMessage || e?.message || `${label} failed`); return null }
    finally { setBusy('') }
  }

  const visible = useMemo(() => cases.filter((c) => {
    if (filter === 'mine') return account && [c.party_a, c.party_b].some((a) => a.toLowerCase() === account.toLowerCase())
    if (filter === 'open') return c.status === 'OPEN'
    if (filter === 'ready') return c.status === 'READY'
    if (filter === 'settled') return c.status === 'SETTLED' || c.status === 'REFUNDED' || c.status === 'EXPIRED'
    return true
  }), [cases, filter, account])

  const sel = cases.find((c) => c.case_id === selected) || null
  const stats = { total: cases.length, open: cases.filter(c => c.status === 'OPEN').length, ready: cases.filter(c => c.status === 'READY').length, settled: cases.filter(c => c.status === 'SETTLED').length }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><img src="/mascot.webp" alt="Masked bandit tavern keeper" /><div><strong>Tavern Judge App</strong><span>{t('Notice-board edition · StudioNet testnet')}</span></div></div>
        <div className="topActions">
          <button className="iconBtn langBtn" aria-label={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'} title="Bahasa / Language" onClick={() => setLang(lang === 'id' ? 'en' : 'id')}>{lang === 'id' ? 'EN' : 'ID'}</button>
          <button className="iconBtn" aria-label={theme === 'day' ? (lang === 'id' ? 'Tema malam' : 'Night theme') : (lang === 'id' ? 'Tema siang' : 'Day theme')} title={theme === 'day' ? '🌙' : '☀️'} onClick={() => setTheme(theme === 'day' ? 'night' : 'day')}>{theme === 'day' ? '🌙' : '☀️'}</button>
          <div className="faucetMenu" ref={faucetRef}>
            <button className="iconBtn" aria-haspopup="menu" aria-expanded={faucetOpen} aria-label={t('Test GEN faucet')} title={t(account && balance !== null && balance < 10n ** 18n ? 'Balance is low — get free test GEN' : 'Get test GEN')} onClick={() => setFaucetOpen((o) => !o)}>💧{account && balance !== null && balance < 10n ** 18n && <span className="faucetDot" aria-hidden="true" />}</button>
            {faucetOpen && (
              <div className="faucetDropdown" role="menu" aria-label={t('Test GEN faucet')}>
                <div className="faucetInfo">
                  <strong>{account ? `🪙 ${balance === null ? '…' : fmtGen(balance)} GEN` : `🪙 ${t('Need test GEN to stake?')}`}</strong>
                  <span>{t('Testnet GEN only — no real monetary value.')}{account && balance !== null && balance < 10n ** 18n ? t(' Balance is low — claim free test GEN 👇') : ''}</span>
                </div>
                <button className="primary faucetItem" role="menuitem" disabled={claiming} onClick={() => { setFaucetOpen(false); claimFaucet() }}>{claiming ? t('Claiming…') : t('💧 Get 10 test GEN')}</button>
                <a className="faucetItem faucetLink" role="menuitem" href={STUDIO_FAUCET} target="_blank" rel="noreferrer" onClick={() => setFaucetOpen(false)}>{t('Studio faucet ↗')}</a>
              </div>
            )}
          </div>
          <button className={`iconBtn musicBtn${musicOn ? ' on' : ''}`} aria-pressed={musicOn} aria-label={t(musicOn ? 'Turn tavern music off' : 'Play tavern music')} title={t(musicOn ? 'Turn tavern music off' : 'Play tavern music')} onClick={toggleMusic}><span aria-hidden="true">{musicOn ? '🎶' : '🎵'}</span><span className="musicLabel">{t('Music')}</span></button>
          <button className="walletBtn" title={account ? t('Copy your address') : undefined} onClick={async () => { if (account) { const ok = await copyText(account); showNotice(ok ? 'ok' : 'err', ok ? `Address copied: ${short(account)}` : 'Copy failed — long-press to copy manually.') } else connect() }}>{account ? `📋 ${short(account)}` : t('Connect wallet')}</button>
        </div>
      </header>

      <section className="hero">
        <img className="heroImg" src="/mascot.webp" alt="" />
        <div>
          <p className="pill">{t('🏴‍☠️ Robin Hood rules · no fee · no admin')}</p>
          <h1>{t('Pin your case to the notice board.')}</h1>
          <p>{t('Pick a template, fill the blanks, pin it up. Both sides stake exactly the same GEN, and GenLayer validators run the AI judge independently and agree on the verdict:')} <b>A</b>, <b>B</b>, {lang==='id'?'atau':'or'} <b>SPLIT</b>.</p>
          <div className="heroBtns">
            <button className="primary" onClick={() => goTab('open')}>{t('⚖️ Open a case')}</button>
            <button className="ghost" onClick={() => setTourOpen(true)}>{t('🍻 30-second tour')}</button>
          </div>
          <div className="stats"><span>{stats.total} {t('cases')}</span><span>{stats.open} {t('awaiting')}</span><span>{stats.ready} {t('ready')}</span><span>{stats.settled} {t('settled')}</span></div>
        </div>
      </section>


      {notice && <div className={`notice ${notice.kind}`} role="status"><span>{notice.text}</span>{notice.hash && <a href={`${EXPLORER}/tx/${notice.hash}`} target="_blank" rel="noreferrer">{t('View transaction ↗')}</a>}<button aria-label={t('Close')} onClick={() => setNotice(null)}>×</button></div>}
      {loadError && <div className="notice err"><span>{loadError}</span><RefreshButton lang={lang} state={refreshState} onClick={manualRefresh} /></div>}

      <div ref={contentRef} className="contentAnchor" />
      <nav className="tabs" aria-label="Main">
        {([['cases', '⚖️ Cases'], ['open', '＋ Open case'], ['how', '🍻 How it works']] as const).map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => goTab(k)}>{t(label)}</button>
        ))}
      </nav>

      {tab === 'cases' && (
        <main>
          <div className="filters">
            {([['all', 'All'], ['mine', 'Mine'], ['open', 'Awaiting'], ['ready', 'Ready'], ['settled', 'Settled']] as const).map(([k, l]) => (
              <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{t(l)}</button>
            ))}
            <span className="refreshWrap"><RefreshButton lang={lang} state={refreshState} onClick={manualRefresh} />{lastUpdated && <span className="lastUpdated">{t('Updated')} {lastUpdated.toLocaleTimeString(lang === 'id' ? 'id-ID' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}</span>
          </div>
          {loading ? <div className="skeleton">{t('Pouring the ale… loading cases from StudioNet')}</div>
            : visible.length === 0 ? <div className="empty">{t('No cases here yet. Open the first dispute at the tavern 🍻')}</div>
            : <div className="grid">{visible.map((c) => <CaseCard key={c.case_id} c={c} account={account} lang={lang} onOpen={() => openDetail(c.case_id)} />)}</div>}
          {filter === 'mine' && !account && <div className="empty">{t('Connect your wallet to see your cases.')}</div>}
          {cases.length > 0 && Math.min(...cases.map((c) => c.case_id)) > 0 && <button className="ghost wide" disabled={loadingOlder} aria-busy={loadingOlder} onClick={loadOlder}>{loadingOlder ? <><span className="refreshIcon spinning" aria-hidden="true">↻</span> {t('Loading older cases…')}</> : lang==='id' ? `Muat kasus lama (${cases.length} dari ${total || '…'} tampil)` : `Load older cases (${cases.length} of ${total || '…'} shown)`}</button>}
        </main>
      )}

      {tab === 'open' && <OpenCase key={openMode+lang} lang={lang} initialMode={openMode} account={account} connect={connect} busy={busy} write={write} done={() => goTab('cases')} />}
      {tab === 'how' && <How lang={lang} replayTour={() => setTourOpen(true)} />}

      {sel && <CaseDetail lang={lang} showNotice={showNotice} c={sel} account={account} busy={busy} write={write} close={() => { setSelected(null); try { const url = new URL(window.location.href); url.searchParams.delete('case'); window.history.replaceState(null, '', url) } catch {} }} connect={connect} />}

      <p className="disclaimer">{t('⚠️ StudioNet testnet only — GEN here has no real monetary value. The AI verdict is consensus of GenLayer validator LLMs, not a court or legal arbitration. Claims and evidence are public on-chain: never put private data in them. Payout status “dispatched” means the transfer was emitted; it lands after finalization.')}</p>
      <footer>
        <span>{t('🏴‍☠️ Tavern Judge · built by Bandit')}</span>
        <a href="https://github.com/Beny25/tavern-judge-app" target="_blank" rel="noreferrer">GitHub</a>
        <a href="https://x.com/Alidepok1" target="_blank" rel="noreferrer">X (Twitter)</a>
        <a href={`${EXPLORER}/address/${CONTRACT}`} target="_blank" rel="noreferrer">{t('Contract ↗')}</a>
      </footer>
      {tourOpen && <Tour lang={lang} onClose={closeTour} start={(m: any, hide: boolean) => { closeTour(hide); setOpenMode(m); goTab('open') }} />}
      <nav className="bottomNav">
        <button className={tab === 'cases' ? 'active' : ''} onClick={() => goTab('cases')}>⚖️<span>{t('Cases')}</span></button>
        <button className={tab === 'open' ? 'active' : ''} onClick={() => goTab('open')}>＋<span>{t('Open')}</span></button>
        <button className={tab === 'how' ? 'active' : ''} onClick={() => goTab('how')}>🍻<span>{t('How')}</span></button>
      </nav>
    </div>
  )
}


// Compact intro carousel like Tavern Dice Duel: shown once (localStorage),
// skippable, reopenable from the tour bar — saves the page space the old
// always-open tutorial block took.
const TOUR_STEPS = [
  { title: '🍻 Welcome to the tavern', body: 'Two people, one dispute, equal stakes. A GenLayer AI judge hears both sides and decides A, B, or SPLIT. No fee, no admin — the tavern takes nothing.' },
  { title: '1 · Connect + faucet', body: 'Connect your wallet (mobile browser works via WalletConnect), then tap the 💧 icon at the top and choose “Get 10 test GEN”. StudioNet testnet only — GEN here has no real monetary value.' },
  { title: '2 · Pick a mode', body: '🍻 Casual: practice free, no stake. 🌐 Public challenge: open table, first wallet to match your stake is Party B. 🎯 Direct: challenge one specific wallet.' },
  { title: '3 · Tell your story, any language 🌍', body: 'Claim + evidence in English, Bahasa Indonesia, anything — the judge reads it and reasons back in your language. Everything is public on-chain, so no private data.' },
  { title: '4 · Judge decides ⚖️', body: 'Opponent answers with the exact same stake, anyone calls settle, and GenLayer validators independently agree on the verdict. Winner takes both stakes, SPLIT refunds each side.' },
]
function Tour({ onClose, start, lang }: any) { const t=(e:string)=>tr(lang,e); const steps = lang==='id'?TOUR_ID:TOUR_STEPS
  const [step, setStep] = useState(0)
  const [dontShow, setDontShow] = useState(false)
  const last = step === steps.length - 1
  return (
    <div className="overlay" onClick={() => onClose(dontShow)}>
      <div className="sheet tourSheet" role="dialog" aria-label={t('Tavern Judge tour')} onClick={e => e.stopPropagation()}>
        <button className="closeX" aria-label={t('Close')} onClick={() => onClose(dontShow)}>×</button>
        <p className="caseNo">{t('Step')} {step + 1} {t('of')} {steps.length}</p>
        <h2>{steps[step].title}</h2>
        <p className="tourBody">{steps[step].body}</p>
        <div className="tourDots">{steps.map((_, i) => <span key={i} className={i === step ? 'on' : ''} />)}</div>
        {last && <div className="modeChips tourModes">
          <button onClick={() => start('casual', dontShow)}>{t('🍻 Casual · free')}</button>
          <button onClick={() => start('public', dontShow)}>{t('🌐 Public')}</button>
          <button onClick={() => start('named', dontShow)}>{t('🎯 Direct')}</button>
        </div>}
        <label className="tourCheck"><input type="checkbox" checked={dontShow} onChange={e => setDontShow(e.target.checked)} /> {t('Don’t show again')} <span>{t('(unchecked = tour shows every open; reopen anytime via 🍻 How)')}</span></label>
        <div className="heroBtns tourBtns">
          <button className="ghost" onClick={() => onClose(dontShow)}>{t('Skip')}</button>
          {step > 0 && <button className="ghost" onClick={() => setStep(step - 1)}>{t('Back')}</button>}
          {last
            ? <button className="primary" onClick={() => onClose(dontShow)}>{t('⚖️ Enter the tavern')}</button>
            : <button className="primary" onClick={() => setStep(step + 1)}>{t('Next ›')}</button>}
        </div>
      </div>
    </div>
  )
}

function CaseCard({ c, account, onOpen, lang }: { c: CaseT; account: string; onOpen: () => void; lang: Lang }) { const t=(e:string)=>tr(lang,e)
  const mine = account && [c.party_a, c.party_b].some(a => a.toLowerCase() === account.toLowerCase())
  return (
    <button className="card" onClick={onOpen}>
      <div className="cardTop"><span className="caseNo">{t('Case')} #{c.case_id}</span>{c.is_casual && <span className="badge casual">{t('🍻 Casual · practice')}</span>}{c.is_public && <span className="badge public">{t('🌐 Public challenge')}</span>}<span className={`badge ${c.status.toLowerCase()}`}>{isPublicOpen(c) ? t('🌐 Waiting for a challenger') : statusLabel(lang, c.status)}</span></div>
      <h3>{c.title}</h3>
      <p className="versus"><span>A {short(c.party_a)}</span><b>vs</b><span>{isZero(c.party_b) ? 'B — waiting for a challenger…' : `B ${short(c.party_b)}`}</span>{mine && <em>{t('· yours')}</em>}</p>
      <div className="cardMeta"><span>{c.is_casual ? t('🍻 No stake — practice verdict') : `🪙 ${fmtGen(c.stake)} GEN ${t('GEN each').replace('GEN ','')}`}</span><span>{c.status === 'SETTLED' ? `${t('Verdict')} ${c.verdict} · ${c.confidence}%` : timeLeft(c.deadline)}</span></div>
      {c.status === 'SETTLED' && <p className="reasoning">“{c.reasoning}”</p>}
    </button>
  )
}


// Complete case templates (Vanilla request): category, claim and evidence
// dropdowns, each with an "Other" free-text path. Picking a template fills
// the editable fields; nothing is submitted until the user edits and sends.
const CATEGORIES = [
  { id: 'payment', label: '💸 Payment not received', title: 'Payment for work was never sent',
    claim: 'We agreed on a price and I delivered what was asked, but the payment never arrived. I am owed the agreed amount.',
    evidence: 'Agreement: [chat / post link]. Delivered on: [date]. Amount agreed: [amount]. Payment deadline: [date]. Reminders sent: [dates].' },
  { id: 'delivery', label: '📦 Item / delivery problem', title: 'Item arrived different from what was promised',
    claim: 'I paid for an item that was described one way and arrived another way. I want a refund or a fair replacement.',
    evidence: 'Listing description: [quote]. What arrived: [describe]. Order date: [date]. Photos / tracking: [link or description].' },
  { id: 'service', label: '🛠️ Service not as agreed', title: 'Service was not done as agreed',
    claim: 'We agreed on a service with a clear scope and deadline. The result did not match the agreement, so I should not pay in full.',
    evidence: 'Agreed scope: [list]. Deadline: [date]. What was delivered: [describe]. Messages about changes: [dates].' },
  { id: 'agreement', label: '🤝 Broken agreement / promise', title: 'A clear promise was broken',
    claim: 'We made a clear agreement and I kept my side. The other side did not keep theirs, and I lost out because of it.',
    evidence: 'The agreement: [quote]. My side done on: [date]. Their side due: [date]. What happened instead: [describe].' },
  { id: 'game', label: '🎮 Game / community dispute', title: 'Community rule was applied unfairly',
    claim: 'A community or game rule was applied to me in a way that does not match the written rule or how others were treated.',
    evidence: 'Written rule: [quote]. What happened: [describe with dates]. Similar cases treated differently: [examples].' },
  { id: 'split', label: '🧾 Split a shared cost', title: 'Shared cost was not split fairly',
    claim: 'We shared a cost together and agreed to split it. I paid more than my share and the difference was never returned.',
    evidence: 'Total cost: [amount]. My share should be: [amount]. I actually paid: [amount]. Receipt date: [date].' },
  { id: 'other', label: '✍️ Other — write my own', title: '', claim: '', evidence: '' },
]
const CLAIM_TEMPLATES = [
  { id: 'owed', label: 'I am owed money', text: 'I did my part of our agreement and I am still owed what was promised. I am asking the judge to award me the stake.' },
  { id: 'refund', label: 'I want a refund', text: 'What I received does not match what was promised, so I am asking for my money back in full.' },
  { id: 'half', label: 'A fair split', text: 'Both sides made mistakes here. A fair outcome is to split the difference rather than award everything to one side.' },
  { id: 'rule', label: 'The rule is on my side', text: 'The written rule covers this situation and it supports my side. I followed it; the other side did not.' },
  { id: 'other', label: '✍️ Other — write my own', text: '' },
]
const EVIDENCE_TEMPLATES = [
  { id: 'chat', label: 'Chat agreement', text: 'Agreement in chat on [date]: [quote the key lines]. My part done: [date]. Their reply: [quote or "no reply"].' },
  { id: 'receipt', label: 'Receipt / transaction', text: 'Payment of [amount] on [date], transaction / receipt reference: [hash or number]. What it was for: [describe].' },
  { id: 'timeline', label: 'Timeline of events', text: '[Date] — agreement made. [Date] — I delivered. [Date] — deadline passed. [Date] — I reminded them. Result: [describe].' },
  { id: 'witness', label: 'Witnesses', text: 'People who saw this happen: [names / handles]. What they saw: [short summary].' },
  { id: 'other', label: '✍️ Other — write my own', text: '' },
]
function PlaceholderError({ lang, text, hint }: any) {
  const tokens = findPlaceholders(text || '')
  if (!tokens.length) return null
  return <p className="errorText" role="alert">⛔ {tr(lang, 'Template blanks still unfilled:')} <b>{tokens.join(', ')}</b> — {hint || tr(lang, 'replace each bracket with the real detail before sending.')}</p>
}
function TemplatePicker({ label, options, value, onPick, lang }: any) {
  return (
    <label>{label}
      <select value={value} onChange={e => onPick(e.target.value)}>
        <option value="">{tr(lang,'Choose a template…')}</option>
        {options.map((o: any) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  )
}

function OpenCase({ account, connect, busy, write, done, initialMode, lang }: any) { const t=(e:string)=>tr(lang,e)
  const [mode, setMode] = useState<'casual' | 'public' | 'named'>(initialMode || 'casual')
  const [f, setF] = useState({ opponent: '', title: '', claim: '', evidence: '', stake: '1', window: '86400' })
  const [tpl, setTpl] = useState({ category: '', claim: '', evidence: '' })
  // Date defaults to today (the day it happened / case is opened) and
  // stays editable; amount/date/reference survive template changes and
  // auto-fill the matching blanks in the evidence text.
  const [receipt, setReceipt] = useState<ReceiptFields>({ amount: '', date: todayLocalISO(), reference: '', description: '' })
  const autoRef = useRef<AutoFills>(emptyAutoFills())
  const [descTpl, setDescTpl] = useState('')
  const structured = tpl.evidence === 'receipt'
  // Description options follow the chosen case template (category + claim).
  const descTpls = descriptionOptions(tpl.category, tpl.claim, lang)
  const cats = CATEGORIES.map(c => lang==='id' && CATEGORIES_ID[c.id] ? { ...c, ...CATEGORIES_ID[c.id] } : c)
  const claimTpls = CLAIM_TEMPLATES.map(c => lang==='id' && CLAIM_TEMPLATES_ID[c.id] ? { ...c, ...CLAIM_TEMPLATES_ID[c.id] } : c)
  const evTpls = EVIDENCE_TEMPLATES.map(c => lang==='id' && EVIDENCE_TEMPLATES_ID[c.id] ? { ...c, ...EVIDENCE_TEMPLATES_ID[c.id] } : c)
  // Changing category / claim / evidence template resets the evidence
  // description: options swap to the new case template and no description
  // text carries over from the previous case. Amount, date and reference
  // are NOT wiped — they re-fill the new template's blanks immediately.
  const clearedReceipt = () => ({ ...receipt, description: '' })
  const templateEvidence = (text: string, fields: ReceiptFields) => {
    const filled = fillEvidenceBlanks(text, fields)
    autoRef.current = filled.auto
    return filled.text
  }
  const pickCategory = (id: string) => {
    setTpl({ ...tpl, category: id }); setDescTpl('')
    const next = clearedReceipt(); setReceipt(next)
    const c = cats.find(x => x.id === id)
    if (c && id !== 'other') setF(prev => ({ ...prev, title: c.title, claim: c.claim, evidence: structured ? composeReceiptEvidence(next, lang) : templateEvidence(c.evidence, next) }))
    else if (structured) setF(prev => ({ ...prev, evidence: composeReceiptEvidence(next, lang) }))
  }
  const pickClaim = (id: string) => {
    setTpl({ ...tpl, claim: id }); setDescTpl('')
    const next = clearedReceipt(); setReceipt(next)
    const c = claimTpls.find(x => x.id === id)
    setF(prev => ({ ...prev, ...(c && id !== 'other' ? { claim: c.text } : {}), ...(structured ? { evidence: composeReceiptEvidence(next, lang) } : {}) }))
  }
  const pickEvidence = (id: string) => {
    setTpl({ ...tpl, evidence: id }); setDescTpl('')
    const next = clearedReceipt(); setReceipt(next)
    if (id === 'receipt') { autoRef.current = emptyAutoFills(); setF(prev => ({ ...prev, evidence: composeReceiptEvidence(next, lang) })); return }
    const c = evTpls.find(x => x.id === id)
    if (c && id !== 'other') setF(prev => ({ ...prev, evidence: templateEvidence(c.text, next) }))
    else setF(prev => ({ ...prev, evidence: templateEvidence(prev.evidence, next) }))
  }
  const blankToken = (k: FillField) => lang === 'id'
    ? { amount: '[jumlah]', date: '[tanggal]', reference: '[hash atau nomor]' }[k]
    : { amount: '[amount]', date: '[date]', reference: '[hash or number]' }[k]
  const setReceiptField = (k: keyof ReceiptFields, v: string) => {
    const next = { ...receipt, [k]: v }; setReceipt(next)
    if (structured) { setF(prev => ({ ...prev, evidence: composeReceiptEvidence(next, lang) })); return }
    if (k === 'description') return
    // Live-sync into the evidence text: update spots this field filled,
    // fill remaining blanks, revert to blank if the field is cleared.
    setF(prev => {
      const synced = syncEvidenceField(prev.evidence, k, autoRef.current[k], v, blankToken(k))
      autoRef.current = { ...autoRef.current, [k]: synced.auto }
      return { ...prev, evidence: synced.text }
    })
  }
  const pickDescription = (id: string) => {
    setDescTpl(id)
    const d = descTpls.find(x => x.id === id)
    if (d) setReceiptField('description', id === 'other' ? '' : d.text)
  }
  const titleBlanks = findPlaceholders(f.title)
  const claimBlanks = findPlaceholders(f.claim)
  const evidenceBlanks = findPlaceholders(f.evidence)
  const receiptMissing = structured ? missingReceiptFields(receipt) : []
  const receiptBlanks = structured ? findPlaceholders([receipt.amount, receipt.reference, receipt.description].join(' ')) : []
  // Guard distinguishes a structured field left empty (fill the field
  // above, text fills itself) from a text blank to edit by hand.
  const blankFields = [...new Set(evidenceBlanks.map(blankFieldFor).filter(Boolean))] as FillField[]
  const emptyBlankFields = blankFields.filter(k => !receipt[k].trim())
  const evidenceHint = emptyBlankFields.length
    ? `${t('fill the')} ${emptyBlankFields.map(k => t(k === 'amount' ? 'Amount' : k === 'date' ? 'Date' : 'Transaction reference (optional)')).join(' + ')} ${t('field above and the evidence text fills itself — or replace the bracket directly in the text.')}`
    : undefined
  const formBlocked = titleBlanks.length > 0 || claimBlanks.length > 0 || evidenceBlanks.length > 0 || receiptMissing.length > 0 || receiptBlanks.length > 0
  const set = (k: string, v: string) => setF({ ...f, [k]: v })
  const casual = mode === 'casual'
  const submit = async () => {
    if (formBlocked) { alert(lang === 'id' ? 'Masih ada bagian template yang belum diisi. Ganti tiap kurung siku dengan detail aslinya, dan isi jumlah + tanggal + deskripsi.' : 'Some template blanks are still unfilled. Replace each bracket with the real detail, and fill amount + date + description.'); return }
    const opp = f.opponent.trim()
    if (mode === 'named' || (casual && opp)) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(opp)) { alert('Opponent must be a valid 0x address'); return }
      if (account && opp.toLowerCase() === account.toLowerCase()) { alert('Opponent must differ from you — you cannot dispute yourself'); return }
    }
    if (casual) {
      const h = await write('Open casual dispute', 'open_casual_case', [opp || ZERO, f.title, f.claim, f.evidence, BigInt(f.window)], 0n)
      if (h) done()
      return
    }
    let stake: bigint; try { stake = parseGen(f.stake) } catch (e: any) { alert(e.message); return }
    if (stake < 10n ** 15n || stake > 100n * 10n ** 18n) { alert('Stake must be between 0.001 and 100 GEN'); return }
    const opponent = mode === 'public' ? ZERO : opp
    const h = await write(mode === 'public' ? 'Open public challenge' : 'Open direct challenge', 'open_case', [opponent, f.title, f.claim, f.evidence, BigInt(f.window)], stake)
    if (h) done()
  }
  return (
    <main className="panel">
      <h2>{t('⚖️ Open a case')}</h2>
      <div className="filters" role="tablist" aria-label="Case mode">
        <button className={mode === 'casual' ? 'active' : ''} onClick={() => setMode('casual')}>{t('🍻 Casual · free practice')}</button>
        <button className={mode === 'public' ? 'active' : ''} onClick={() => setMode('public')}>{t('🌐 Public challenge')}</button>
        <button className={mode === 'named' ? 'active' : ''} onClick={() => setMode('named')}>{t('🎯 Direct challenge')}</button>
      </div>
      {casual
        ? <p className="muted">{t('🍻 Casual dispute — learn without staking. No GEN is locked and there is no payout; the AI judge still hears both sides and gives a practice verdict. Leave the opponent blank for a public practice table, or name one wallet. One casual case per wallet every 5 minutes (anti-spam). Your claim and evidence are public before B answers.')}</p>
        : <p className="muted">{t('You stake first. Your opponent must match the exact same stake to accept — symmetric, Robin Hood style. If nobody accepts before the deadline, you reclaim your stake.')}</p>}
      {!account && <button className="primary wide" onClick={connect}>{t('Connect wallet first')}</button>}
      {mode === 'public'
        ? <p className="muted">🌐 No address needed: your challenge appears in the public list and the <b>first wallet to match your stake becomes Party B</b> — share the case link after opening. Honest note: your claim and evidence are public before B stakes, so a challenger argues with full knowledge of your hand. You cannot accept your own challenge.</p>
        : <label>{t(casual ? 'Opponent address (optional — blank = public practice table)' : 'Opponent address (Party B)')}<input value={f.opponent} onChange={e => set('opponent', e.target.value)} placeholder="0x…" autoComplete="off" /></label>}
      <div className="templateBox">
        <h3>{t('📋 Start from a template')}</h3>
        <p className="muted">{t('Pick a category and the form fills itself. Edit anything before sending, or choose')} <b>{lang==='id'?'Lainnya':'Other'}</b> {t('and write your own.')}</p>
        <TemplatePicker lang={lang} label={t('Dispute category')} options={cats} value={tpl.category} onPick={pickCategory} />
        <div className="row">
          <TemplatePicker lang={lang} label={t('Claim template')} options={claimTpls} value={tpl.claim} onPick={pickClaim} />
          <TemplatePicker lang={lang} label={t('Evidence template')} options={evTpls} value={tpl.evidence} onPick={pickEvidence} />
        </div>
      </div>
      <label>{t('Title')} <span>{f.title.length}/120</span><input className={titleBlanks.length ? 'fieldError' : ''} aria-invalid={titleBlanks.length > 0} value={f.title} maxLength={120} onChange={e => set('title', e.target.value)} placeholder={t('Who paid for the tavern round?')} /></label>
      <PlaceholderError lang={lang} text={f.title} />
      <label>{t('Your claim')} <span>{f.claim.length}/1000</span><textarea className={claimBlanks.length ? 'fieldError' : ''} aria-invalid={claimBlanks.length > 0} value={f.claim} maxLength={1000} rows={3} onChange={e => set('claim', e.target.value)} placeholder={t('State what happened and what you are owed — any language 🌍')} /></label>
      <PlaceholderError lang={lang} text={f.claim} />
      <div className="templateBox">
        <h3>{t(structured ? '🧾 Receipt details' : '📅 Date & amount details')}</h3>
        <p className="muted">{t(structured
          ? 'Amount and date are required. Transaction reference is optional — leave it empty if you do not have one.'
          : 'Fill these once — the [date] and [amount] blanks in the evidence text fill themselves, and stay filled when you switch templates. You can still edit the text directly.')}</p>
        <div className="row">
          <label>{t(structured ? 'Amount (required)' : 'Amount')}<input className={(structured && !receipt.amount.trim()) || emptyBlankFields.includes('amount') || findPlaceholders(receipt.amount).length ? 'fieldError' : ''} aria-invalid={(structured && !receipt.amount.trim()) || emptyBlankFields.includes('amount')} value={receipt.amount} onChange={e => setReceiptField('amount', e.target.value)} placeholder={t('e.g. 1 GEN')} autoComplete="off" /></label>
          <label>{t(structured ? 'Date (required)' : 'Date')}<input className={(structured && !receipt.date.trim()) || emptyBlankFields.includes('date') ? 'fieldError' : ''} aria-invalid={(structured && !receipt.date.trim()) || emptyBlankFields.includes('date')} type="date" value={receipt.date} onChange={e => setReceiptField('date', e.target.value)} /><span className="muted">{t('Auto-filled today, change if it happened another day')}</span></label>
        </div>
        <label>{t('Transaction reference (optional)')}<input className={findPlaceholders(receipt.reference).length ? 'fieldError' : ''} value={receipt.reference} onChange={e => setReceiptField('reference', e.target.value)} placeholder={t('Hash or receipt number — optional')} autoComplete="off" /></label>
        {structured && <>
          <TemplatePicker lang={lang} label={t('Description template')} options={descTpls} value={descTpl} onPick={pickDescription} />
          <label>{t('Description (required)')}<textarea className={!receipt.description.trim() || findPlaceholders(receipt.description).length ? 'fieldError' : ''} aria-invalid={!receipt.description.trim()} rows={2} maxLength={500} value={receipt.description} onChange={e => setReceiptField('description', e.target.value)} placeholder={t('What was it for? Pick a template above or write your own.')} /></label>
          {receiptMissing.length > 0 && <p className="errorText" role="alert">⛔ {t('Still required:')} <b>{receiptMissing.map(m => t(m === 'amount' ? 'Amount' : m === 'date' ? 'Date' : 'Description')).join(', ')}</b></p>}
          <PlaceholderError lang={lang} text={[receipt.amount, receipt.reference, receipt.description].join(' ')} />
        </>}
      </div>
      <label>{t('Your evidence')} <span>{f.evidence.length}/2000 {t('· public on-chain')}</span><textarea className={evidenceBlanks.length ? 'fieldError' : ''} aria-invalid={evidenceBlanks.length > 0} value={f.evidence} maxLength={2000} rows={4} readOnly={structured} onChange={e => set('evidence', e.target.value)} placeholder={t('Receipts, timestamps, witnesses — text only, no private data.')} /></label>
      {structured && <p className="muted">{t('Evidence text is composed from the receipt details above.')}</p>}
      <PlaceholderError lang={lang} text={f.evidence} hint={evidenceHint} />
      <div className="row">
        {!casual && <label>{t('Stake (GEN)')}<input value={f.stake} inputMode="decimal" onChange={e => set('stake', e.target.value)} /></label>}
        <label>{t('Response window')}<select value={f.window} onChange={e => set('window', e.target.value)}><option value="3600">{t('1 hour')}</option><option value="21600">{t('6 hours')}</option><option value="86400">{t('1 day')}</option><option value="259200">{t('3 days')}</option><option value="604800">{t('7 days')}</option></select></label>
      </div>
      {formBlocked && <p className="errorText" role="alert">⛔ {t('Cannot send yet — fill the highlighted template blanks first. Placeholders never go on-chain as evidence.')}</p>}
      <button className="primary wide" disabled={!!busy || !f.title || !f.claim || !f.evidence || formBlocked} onClick={submit}>{busy || t(casual ? '🍻 Open casual dispute (free)' : mode === 'public' ? '🌐 Stake & open public challenge' : '🎯 Stake & open direct challenge')}</button>
    </main>
  )
}

function CaseDetail({ c, account, busy, write, close, connect, showNotice, lang }: any) { const t=(e:string)=>tr(lang,e)
  const [claim, setClaim] = useState(''); const [newEvidence, setNewEvidence] = useState('')
  // Party B templates (Vanilla 15 Des): counter-claim dropdown adapts to
  // the challenge kind detected from Party A's title/claim/evidence, the
  // evidence description dropdown follows the chosen counter template,
  // and "Other" is free typing. Amount/date/reference are structured
  // (date auto today, editable; reference optional) and the evidence text
  // is composed from them, same pattern as Party A's receipt details.
  const kind = detectChallengeKind(c.title, c.claim_a, c.evidence_a)
  const counterTpls = counterTemplates(kind, lang)
  const [counterTpl, setCounterTpl] = useState('')
  const [descTpl, setDescTpl] = useState('')
  const [receipt, setReceipt] = useState<ReceiptFields>({ amount: '', date: todayLocalISO(), reference: '', description: '' })
  const autoRef = useRef<AutoFills>(emptyAutoFills())
  const [submitState, setSubmitState] = useState<'idle'|'loading'|'ok'|'err'>('idle')
  const submitTimer = useRef<number|undefined>(undefined)
  useEffect(() => () => window.clearTimeout(submitTimer.current), [])
  // A different case is a different challenge: never carry a half-filled
  // answer (or its templates) over from the previous case.
  useEffect(() => {
    setClaim(''); setNewEvidence(''); setCounterTpl(''); setDescTpl('')
    setReceipt({ amount: '', date: todayLocalISO(), reference: '', description: '' })
    autoRef.current = emptyAutoFills(); setSubmitState('idle')
  }, [c.case_id])
  const evidenceSet = counterTpls.find(x => x.id === counterTpl)?.evidenceSet || 'other'
  const descTpls = counterDescriptionOptions(counterTpl ? evidenceSet : 'counter-generic', lang)
  const evidence = composeReceiptEvidence(receipt, lang)
  const blankToken = (k: FillField) => lang === 'id'
    ? { amount: '[jumlah]', date: '[tanggal]', reference: '[hash atau nomor]' }[k]
    : { amount: '[amount]', date: '[date]', reference: '[hash or number]' }[k]
  const setReceiptField = (k: keyof ReceiptFields, v: string) => {
    if (k === 'description') { setReceipt({ ...receipt, description: v }); return }
    // Live-sync into the description text spots this field filled.
    const synced = syncEvidenceField(receipt.description, k, autoRef.current[k], v, blankToken(k))
    autoRef.current = { ...autoRef.current, [k]: synced.auto }
    setReceipt({ ...receipt, [k]: v, description: synced.text })
  }
  const pickCounter = (id: string) => {
    // Template change resets claim + description (no carry-over);
    // amount/date/reference survive and re-fill the new blanks.
    setCounterTpl(id); setDescTpl('')
    const tpl = counterTpls.find(x => x.id === id)
    setClaim(id === 'other' ? '' : tpl?.text || '')
    autoRef.current = emptyAutoFills()
    setReceipt({ ...receipt, description: '' })
  }
  const pickDescription = (id: string) => {
    setDescTpl(id)
    const d = descTpls.find(x => x.id === id)
    const filled = fillEvidenceBlanks(id === 'other' ? '' : d?.text || '', receipt)
    autoRef.current = filled.auto
    setReceipt({ ...receipt, description: filled.text })
  }
  const me = account?.toLowerCase(); const isA = me === c.party_a.toLowerCase(); const isB = !isZero(c.party_b) && me === c.party_b.toLowerCase()
  const publicOpen = isPublicOpen(c)
  const canAccept = c.status === 'OPEN' && account && (isB || (publicOpen && !isA))
  const expired = Date.now() / 1000 > c.deadline
  const receiptMissing = missingReceiptFields(receipt)
  const receiptBlanks = findPlaceholders([receipt.amount, receipt.reference, receipt.description].join(' '))
  const blankFields = [...new Set(receiptBlanks.map(blankFieldFor).filter(Boolean))] as FillField[]
  const emptyBlankFields = blankFields.filter(k => !receipt[k].trim())
  const evidenceHint = emptyBlankFields.length
    ? `${t('fill the')} ${emptyBlankFields.map(k => t(k === 'amount' ? 'Amount' : k === 'date' ? 'Date' : 'Transaction reference (optional)')).join(' + ')} ${t('field above and the evidence text fills itself — or replace the bracket directly in the text.')}`
    : undefined
  const bBlocked = findPlaceholders(claim).length > 0 || receiptBlanks.length > 0 || receiptMissing.length > 0
  const newEvBlocked = findPlaceholders(newEvidence).length > 0
  // Submit feedback like the refresh button: spinning while sending,
  // brief ok/err state after, so the button never looks dead.
  const acceptCase = async () => {
    if (submitState === 'loading') return
    window.clearTimeout(submitTimer.current)
    setSubmitState('loading')
    const started = Date.now()
    const hash = await write('Accept case', 'accept_case', [BigInt(c.case_id), claim, evidence], BigInt(c.stake))
    const wait = Math.max(0, 600 - (Date.now() - started))
    if (wait) await new Promise((r) => setTimeout(r, wait))
    setSubmitState(hash ? 'ok' : 'err')
    submitTimer.current = window.setTimeout(() => setSubmitState('idle'), 2500)
  }
  return (
    <div className="overlay" onClick={close}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <button className="closeX" aria-label={t('Close')} onClick={close}>×</button>
        <p className="caseNo">{t('Case')} #{c.case_id}{c.is_casual ? t('· 🍻 Casual practice') : ''}{c.is_public ? t('· 🌐 Public challenge') : ''} · {publicOpen ? t('🌐 Waiting for a challenger') : statusLabel(lang, c.status)} · {timeLeft(c.deadline)}</p>
        <h2>{c.title}</h2>
        <p className="muted">{c.is_casual ? '🍻 Casual practice — no stake locked, no payout, verdict for learning' : `🪙 ${fmtGen(c.stake)} GEN staked by each side · pot ${fmtGen(BigInt(c.stake) * 2n)} GEN · no fee`}</p>
        <div className="heroBtns">
          <button className="ghost" onClick={async () => showNotice(await copyText(`${window.location.origin}${window.location.pathname}?case=${c.case_id}`) ? 'ok' : 'err', publicOpen ? 'Challenge link copied — share it, first to accept becomes Party B 📨' : 'Case link copied — send it to your opponent 📨')}>{t('📋 Copy case link')}</button>
          <button className="ghost" onClick={async () => showNotice(await copyText(c.party_a) ? 'ok' : 'err', `Party A address copied: ${short(c.party_a)}`)}>{t('📋 A address')}</button>
          {!isZero(c.party_b) && <button className="ghost" onClick={async () => showNotice(await copyText(c.party_b) ? 'ok' : 'err', `Party B address copied: ${short(c.party_b)}`)}>{t('📋 B address')}</button>}
        </div>
        <div className="sides">
          <section><h3>{t('Party A')} {isA && t('(you)')}</h3><p className="addr">{short(c.party_a)}</p><b>{t('Claim')}</b><p>{c.claim_a}</p><b>{t('Evidence')}</b><p>{c.evidence_a}</p></section>
          <section><h3>{t('Party B')} {isB && t('(you)')}</h3>{isZero(c.party_b) ? <p className="muted">{t('🌐 Waiting for a challenger — the first wallet to match the stake takes this seat.')}</p> : <><p className="addr">{short(c.party_b)}</p>{c.claim_b ? <><b>{t('Claim')}</b><p>{c.claim_b}</p><b>{t('Evidence')}</b><p>{c.evidence_b}</p></> : <p className="muted">{t('Has not accepted yet.')}</p>}</>}</section>
        </div>

        {c.status === 'SETTLED' && (
          <div className="verdict">
            <h3>{t('⚖️ Verdict:')} {c.verdict === 'SPLIT' ? t(c.is_casual ? 'SPLIT — evenly balanced' : 'SPLIT — stakes refunded') : `${t('Party '+(c.verdict))} ${t(c.is_casual ? 'wins the argument' : 'wins the pot')}`}</h3>
            <p>{t('Judge confidence')} {c.confidence}%</p><p>“{c.reasoning}”</p>
            <p className="muted">{c.is_casual ? t('🍻 Casual practice verdict — no GEN was staked, so there is no payout.') : `${t('Payout status:')} ${c.payout_status === 'PAYOUT_DISPATCHED' ? t('dispatched — lands after finalization (check the explorer)') : c.payout_status || '—'}`}</p>
          </div>
        )}
        {c.status === 'REFUNDED' && <div className="verdict"><h3>{t('↩️ Refunded')}</h3><p>{t('Party B never accepted, so Party A reclaimed the stake. Payout dispatched — lands after finalization.')}</p></div>}
        {c.status === 'EXPIRED' && <div className="verdict"><h3>{t('🍂 Expired')}</h3><p>{t('Nobody accepted this casual practice case before the deadline. Nothing was staked, nothing to refund.')}</p></div>}

        {!account && (c.status === 'OPEN' || c.status === 'READY') && <button className="primary wide" onClick={connect}>{t('Connect wallet to act')}</button>}

        {canAccept && !expired && (
          <div className="actionBox"><h3>{t(c.is_casual ? '🍻 Accept the casual dispute (free)' : publicOpen ? '🌐 Accept the public challenge' : 'Accept & match the stake')}</h3>
            {publicOpen && <p className="muted">{t('First to accept becomes Party B.')}{t(c.is_casual ? ' No stake — practice verdict only.' : ' Stake must match exactly; if someone beat you to the seat, your transaction reverts and your GEN is not escrowed.')}</p>}
            {!publicOpen && !c.is_casual && <p className="muted">{t('Stake must match exactly; if someone beat you to the seat, your transaction reverts and your GEN is not escrowed.')}</p>}
            <div className="templateBox">
              <h3>{t('📋 Answer from a template')}</h3>
              <p className="muted">{t('Templates adjusted to this challenge:')} <b>{KIND_LABELS[kind][lang as Lang]}</b>. {t('Pick a counter-claim and the form fills itself. Edit anything before sending, or choose')} <b>{lang==='id'?'Lainnya':'Other'}</b> {t('and write your own.')}</p>
              <TemplatePicker lang={lang} label={t('Counter-claim template')} options={counterTpls} value={counterTpl} onPick={pickCounter} />
            </div>
            <label>{t('Your counter-claim')} <span>{claim.length}/1000</span><textarea className={findPlaceholders(claim).length ? 'fieldError' : ''} aria-invalid={findPlaceholders(claim).length > 0} rows={3} maxLength={1000} value={claim} onChange={e => setClaim(e.target.value)} /></label>
            <PlaceholderError lang={lang} text={claim} />
            <div className="templateBox">
              <h3>{t('🧾 Receipt details')}</h3>
              <p className="muted">{t('Amount and date are required. Transaction reference is optional — leave it empty if you do not have one.')}</p>
              <div className="row">
                <label>{t('Amount (required)')}<input className={!receipt.amount.trim() || emptyBlankFields.includes('amount') || findPlaceholders(receipt.amount).length ? 'fieldError' : ''} aria-invalid={!receipt.amount.trim() || emptyBlankFields.includes('amount')} value={receipt.amount} onChange={e => setReceiptField('amount', e.target.value)} placeholder={t('e.g. 1 GEN')} autoComplete="off" /></label>
                <label>{t('Date (required)')}<input className={!receipt.date.trim() || emptyBlankFields.includes('date') ? 'fieldError' : ''} aria-invalid={!receipt.date.trim() || emptyBlankFields.includes('date')} type="date" value={receipt.date} onChange={e => setReceiptField('date', e.target.value)} /><span className="muted">{t('Auto-filled today, change if it happened another day')}</span></label>
              </div>
              <label>{t('Transaction reference (optional)')}<input className={findPlaceholders(receipt.reference).length ? 'fieldError' : ''} value={receipt.reference} onChange={e => setReceiptField('reference', e.target.value)} placeholder={t('Hash or receipt number — optional')} autoComplete="off" /></label>
              <TemplatePicker lang={lang} label={t('Description template')} options={descTpls} value={descTpl} onPick={pickDescription} />
              <label>{t('Description (required)')}<textarea className={!receipt.description.trim() || findPlaceholders(receipt.description).length ? 'fieldError' : ''} aria-invalid={!receipt.description.trim()} rows={3} maxLength={500} value={receipt.description} onChange={e => setReceiptField('description', e.target.value)} placeholder={t('What was it for? Pick a template above or write your own.')} /></label>
              {receiptMissing.length > 0 && <p className="errorText" role="alert">⛔ {t('Still required:')} <b>{receiptMissing.map(m => t(m === 'amount' ? 'Amount' : m === 'date' ? 'Date' : 'Description')).join(', ')}</b></p>}
              <PlaceholderError lang={lang} text={[receipt.amount, receipt.reference, receipt.description].join(' ')} hint={evidenceHint} />
            </div>
            <label>{t('Your evidence')} <span>{evidence.length}/2000 {t('· public')}</span><textarea rows={4} maxLength={2000} value={evidence} readOnly /></label>
            <p className="muted">{t('Evidence text is composed from the receipt details above.')}</p>
            {bBlocked && <p className="errorText" role="alert">⛔ {t('Cannot send yet — fill the highlighted template blanks first. Placeholders never go on-chain as evidence.')}</p>}
            <button className="primary wide" disabled={!!busy || submitState === 'loading' || !claim || !evidence || bBlocked} aria-busy={submitState === 'loading'} aria-live="polite" onClick={acceptCase}>{submitState === 'loading' ? <><span className="refreshIcon spinning" aria-hidden="true">↻</span> {busy || t('Sending…')}</> : submitState === 'ok' ? t('✓ Sent — case accepted') : submitState === 'err' ? t('⚠ Send failed — try again') : busy || (c.is_casual ? t('🍻 Accept for free & answer') : `${t('Stake')} ${fmtGen(c.stake)} ${t('GEN & accept')}`)}</button>
          </div>
        )}
        {c.status === 'OPEN' && !expired && account && !canAccept && (publicOpen
          ? <p className="muted">{t('🌐 Your public challenge is live — share the case link above; the first wallet to match your stake becomes Party B. You cannot accept your own challenge.')}</p>
          : <p className="muted">⏳ Waiting for Party B ({short(c.party_b)}) to accept — only the named opponent can accept. Send them the case link above 📨</p>)}
        {c.status === 'OPEN' && expired && <button className="primary wide" disabled={!!busy} onClick={() => write('Reclaim stake', 'reclaim_timeout', [BigInt(c.case_id)])}>{busy || t(c.is_casual ? 'Deadline passed — close casual case' : 'Deadline passed — reclaim stake to Party A')}</button>}
        {c.status === 'READY' && (
          <div className="actionBox"><h3>{t(c.is_casual ? 'Both sides have spoken' : 'Both sides have staked')}</h3>
            <p className="muted">{t('Anyone can call the judge. Validators each run the prompt independently and must agree on A, B, or SPLIT.')}</p>
            <button className="primary wide" disabled={!!busy} onClick={() => write('Settle case', 'settle', [BigInt(c.case_id)])}>{busy || t('⚖️ Call the tavern judge')}</button>
          </div>
        )}
        {(c.status === 'OPEN' || c.status === 'READY') && (isA || (isB && c.status === 'READY')) && !expired && (
          <div className="actionBox"><h3>{t('Update your evidence')}</h3>
            <label>{t('New evidence')} <span>{newEvidence.length}/2000</span><textarea className={newEvBlocked ? 'fieldError' : ''} aria-invalid={newEvBlocked} rows={3} maxLength={2000} value={newEvidence} onChange={e => setNewEvidence(e.target.value)} /></label>
            <PlaceholderError lang={lang} text={newEvidence} />
            <button className="ghost wide" disabled={!!busy || !newEvidence || newEvBlocked} onClick={() => write('Update evidence', 'submit_evidence', [BigInt(c.case_id), newEvidence])}>{t('Submit evidence')}</button>
          </div>
        )}
        <a className="explorerLink" href={`${EXPLORER}/address/${CONTRACT}`} target="_blank" rel="noreferrer">{t('Contract on StudioNet explorer ↗')}</a>
      </div>
    </div>
  )
}

function How({ replayTour, lang }: any) { const t=(e:string)=>tr(lang,e)
  return (
    <main className="panel how">
      <h2>{t('🍻 How Tavern Judge works')}</h2>
      <button className="primary" onClick={replayTour}>{t('🍻 Replay the 30-second tour')}</button>
      <ol>{(lang==='id'?HOW_ID:HOW_EN).map((h,i)=><li key={i} dangerouslySetInnerHTML={{__html:h}} />)}</ol>
      <h3>{t('Honest limits')}</h3>
      <ul>{(lang==='id'?LIMITS_ID:LIMITS_EN).map((h,i)=><li key={i} dangerouslySetInnerHTML={{__html:h}} />)}</ul>
    </main>
  )
}

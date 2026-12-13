import { useEffect, useState } from 'react'
import { CheckCircle2, Coins, HeartHandshake, ShieldCheck } from 'lucide-react'
import { api } from '../api.js'

export default function SponsorDemo() {
  const [info, setInfo] = useState(null)
  const [amount, setAmount] = useState('0.25')
  const [tx, setTx] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => {
    api('/public/sponsor').then(setInfo).catch(e => setErr(e.message))
  }

  useEffect(() => { load() }, [])

  const fund = async (val) => {
    setErr('')
    setTx(null)
    setBusy(true)
    try {
      const res = await api('/public/sponsor/fund', { method: 'POST', body: { amount_eth: String(val) } })
      setTx(res)
      load()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-5 py-14 space-y-8">
      <div className="card bg-gradient-to-br from-lavender/45 via-white to-teal-50/40">
        <div className="flex items-center gap-3 mb-3">
          <div className="h-12 w-12 rounded-2xl bg-teal text-white grid place-items-center">
            <HeartHandshake size={26} />
          </div>
          <div>
            <span className="rounded-full bg-lavender px-3 py-0.5 text-xs font-bold text-lavender-600">Test Network Demo</span>
            <h1 className="text-3xl font-extrabold text-navy mt-1">Sponsor a Milestone Scholarship</h1>
          </div>
        </div>
        <p className="text-navy/80 max-w-2xl">
          Fund the SignTeach Scholarship Escrow smart contract with test ETH. Funds stay locked on-chain until the school admin confirms course completion, and each student can claim a scholarship only once. No student names, marks, or documents are ever stored on-chain.
        </p>
      </div>

      {err && <p role="alert" className="card border-red-200 bg-red-50 text-red-800 font-semibold">{err}</p>}
      {tx && (
        <div role="status" className="card border-teal bg-teal-50 flex items-start gap-3">
          <CheckCircle2 className="text-teal shrink-0 mt-0.5" size={24} />
          <div className="text-sm">
            <p className="font-bold text-navy">Funded {tx.amountEth} test ETH to ScholarshipEscrow!</p>
            <p className="font-mono text-xs break-all mt-1">Tx Hash: {tx.txHash}</p>
            <p className="text-navy/75 mt-1">Updated pool balance: <strong>{tx.poolBalanceEth} test ETH</strong></p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card text-center">
          <p className="text-xs font-bold uppercase text-navy/60">Escrow Pool Balance</p>
          <p className="text-3xl font-extrabold text-teal mt-1">
            {info?.escrow?.poolBalanceEth ? `${info.escrow.poolBalanceEth} ETH` : 'Offline'}
          </p>
        </div>
        <div className="card text-center">
          <p className="text-xs font-bold uppercase text-navy/60">Total Funded</p>
          <p className="text-3xl font-extrabold text-navy mt-1">
            {info?.escrow?.totalFundedEth ? `${info.escrow.totalFundedEth} ETH` : '–'}
          </p>
        </div>
        <div className="card text-center">
          <p className="text-xs font-bold uppercase text-navy/60">Scholarships Released</p>
          <p className="text-3xl font-extrabold text-navy mt-1">{info?.scholarships_released ?? 0}</p>
        </div>
      </div>

      <div className="card space-y-4">
        <h2 className="text-xl font-extrabold text-navy flex items-center gap-2">
          <Coins className="text-teal" /> Deposit Test Funds to Escrow
        </h2>
        <div className="flex flex-wrap gap-3">
          {['0.1', '0.25', '0.5', '1.0'].map(v => (
            <button
              key={v}
              type="button"
              disabled={busy}
              onClick={() => { setAmount(v); fund(v) }}
              className="btn-outline !py-3 !px-5 text-base"
            >
              Fund {v} test ETH
            </button>
          ))}
        </div>
        <form onSubmit={e => { e.preventDefault(); fund(amount) }} className="flex flex-wrap gap-3 pt-2">
          <label className="flex-1 min-w-[180px]">
            <span className="sr-only">Custom test ETH amount</span>
            <input type="number" step="0.01" min="0.01" value={amount} onChange={e => setAmount(e.target.value)} className="input" />
          </label>
          <button className="btn-primary !px-6" disabled={busy}>{busy ? 'Sending transaction…' : 'Send Test ETH'}</button>
        </form>
        <p className="text-xs text-navy/60 flex items-center gap-1.5">
          <ShieldCheck size={14} className="text-teal shrink-0" />
          Contract: <code className="font-mono">{info?.escrow?.escrowAddress || 'Start Hardhat node + deploy + bridge.js to interact live'}</code>
        </p>
      </div>
    </section>
  )
}

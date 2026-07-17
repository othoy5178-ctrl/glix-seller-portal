import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const DEFAULT_API_URL = import.meta.env.VITE_API_URL || 'https://voice-api-production-703d.up.railway.app';
const STORAGE_KEY = 'glix-coin-seller-session';

const money = (value) => new Intl.NumberFormat('en-US').format(Number(value || 0));
const niceDate = (value) => value ? new Date(value).toLocaleString() : '-';

async function parseApiResponse(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const hint = text.trim().startsWith('<')
      ? 'API returned HTML instead of JSON. Check the API Base URL and backend route.'
      : 'API returned a non-JSON response.';
    throw new Error(`${hint} URL: ${response.url}`);
  }
}

function readSession() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; }
}

function App() {
  const [session, setSession] = useState(readSession);

  if (!session) return <AuthScreen onLogin={setSession} />;
  return <SellerDashboard session={session} setSession={setSession} />;
}

function AuthScreen({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [apiBase, setApiBase] = useState(DEFAULT_API_URL);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phoneNumber: '',
    city: '',
    paymentMethod: 'JazzCash',
    note: '',
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';

  const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const endpoint = isRegister ? '/coin-seller/register' : '/coin-seller/login';
      const payload = isRegister ? form : { email: form.email, password: form.password };
      const response = await fetch(`${apiBase}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseApiResponse(response);
      if (!response.ok || data?.success === false) throw new Error(data?.message || 'Request failed');

      if (isRegister) {
        setNotice(data?.message || 'Request submitted. Wait for admin approval.');
        setMode('login');
        return;
      }

      const nextSession = { apiBase, token: data.token, seller: data.seller };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
      onLogin(nextSession);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="authPage">
      <form className="authPanel" onSubmit={submit}>
        <div>
          <p className="eyebrow">Glix Coins</p>
          <h1>{isRegister ? 'Coin Seller Registration' : 'Coin Seller Portal'}</h1>
          <p className="muted">
            {isRegister
              ? 'Submit your seller request. Admin approval is required before you can sell coins.'
              : 'Approved sellers can add coins to users by Glix ID.'}
          </p>
        </div>
        {error && <div className="errorBox">{error}</div>}
        {notice && <div className="noticeBox">{notice}</div>}
        <label>API Base URL<input value={apiBase} onChange={(e) => setApiBase(e.target.value)} /></label>
        {isRegister && <label>Full Name<input value={form.name} onChange={(e) => set('name', e.target.value)} required /></label>}
        <label>Email<input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /></label>
        <label>Password<input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} minLength="6" required /></label>
        {isRegister && (
          <>
            <label>Phone Number<input value={form.phoneNumber} onChange={(e) => set('phoneNumber', e.target.value)} required /></label>
            <label>City<input value={form.city} onChange={(e) => set('city', e.target.value)} /></label>
            <label>Payment Method<select value={form.paymentMethod} onChange={(e) => set('paymentMethod', e.target.value)}><option>JazzCash</option><option>Easypaisa</option><option>Bank</option><option>Cash</option><option>Other</option></select></label>
            <label>Note<textarea value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="Tell admin about your selling plan" /></label>
          </>
        )}
        <button className="primary" disabled={busy}>{busy ? 'Please wait...' : isRegister ? 'Submit Request' : 'Sign In'}</button>
        <button type="button" className="linkButton" onClick={() => { setError(''); setNotice(''); setMode(isRegister ? 'login' : 'register'); }}>
          {isRegister ? 'Back to login' : 'Register as coin seller'}
        </button>
      </form>
    </main>
  );
}

function useSellerApi(session, setSession) {
  return useCallback(async (path, options = {}) => {
    const response = await fetch(`${session.apiBase}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
        ...(options.headers || {}),
      },
    });
    const data = await parseApiResponse(response);
    if (!response.ok || data?.success === false) {
      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem(STORAGE_KEY);
        setSession(null);
      }
      throw new Error(data?.message || `Request failed (${response.status})`);
    }
    return data;
  }, [session, setSession]);
}

function SellerDashboard({ session, setSession }) {
  const request = useSellerApi(session, setSession);
  const [seller, setSeller] = useState(session.seller || {});
  const [transactions, setTransactions] = useState([]);
  const [sale, setSale] = useState({ glixId: '', coins: '', paymentMethod: 'JazzCash', note: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [meData, txData] = await Promise.all([
        request('/coin-seller/me'),
        request('/coin-seller/transactions'),
      ]);
      setSeller(meData.seller || {});
      setTransactions(txData.transactions || []);
      const nextSession = { ...session, seller: meData.seller || {} };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
    } catch (err) {
      setError(err.message);
    }
  }, [request, session]);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => [
    ['Available Balance', seller.sellerBalance],
    ['Total Sold', seller.sellerTotalSold],
    ['Sales Count', transactions.length],
  ], [seller, transactions.length]);

  const submitSale = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const data = await request('/coin-seller/sell', {
        method: 'POST',
        body: JSON.stringify({ ...sale, coins: Number(sale.coins) }),
      });
      setNotice(`${money(data.transaction?.coins)} coins added to ${data.buyer?.glixId}.`);
      setSale({ glixId: '', coins: '', paymentMethod: 'JazzCash', note: '' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><div className="brandMark">C</div><div><strong>Coin Seller</strong><span>{seller.name || 'Seller'}</span></div></div>
        <button className="logout" onClick={() => { localStorage.removeItem(STORAGE_KEY); setSession(null); }}>Logout</button>
      </aside>
      <main className="content">
        <header className="topbar">
          <div><p className="eyebrow">Seller Panel</p><h2>Sell Coins</h2></div>
          <div className="userPill"><span>{seller.name || 'Seller'}</span><small>{seller.email}</small></div>
        </header>
        {error && <div className="errorBox spaced">{error}</div>}
        {notice && <div className="noticeBox spaced">{notice}</div>}
        <section className="statGrid">
          {stats.map(([label, value]) => <div className="statCard" key={label}><span>{label}</span><strong>{money(value)}</strong></div>)}
        </section>
        <section className="panelGrid">
          <form className="panel formPanel" onSubmit={submitSale}>
            <h3>Add Coins By Glix ID</h3>
            <label>Buyer Glix ID<input value={sale.glixId} onChange={(e) => setSale({ ...sale, glixId: e.target.value })} required /></label>
            <label>Coins<input type="number" min="1" value={sale.coins} onChange={(e) => setSale({ ...sale, coins: e.target.value })} required /></label>
            <label>Payment Method<select value={sale.paymentMethod} onChange={(e) => setSale({ ...sale, paymentMethod: e.target.value })}><option>JazzCash</option><option>Easypaisa</option><option>Bank</option><option>Cash</option><option>Other</option></select></label>
            <label>Note<textarea value={sale.note} onChange={(e) => setSale({ ...sale, note: e.target.value })} placeholder="Payment reference or details" /></label>
            <button className="primary" disabled={busy}>{busy ? 'Processing...' : 'Add Coins'}</button>
          </form>
          <div className="panel transactionsPanel">
            <div className="panelHeader"><h3>My Transactions</h3><button onClick={load}>Refresh</button></div>
            <table>
              <thead><tr><th>Buyer</th><th>Coins</th><th>Payment</th><th>Date</th></tr></thead>
              <tbody>
                {transactions.map(item => (
                  <tr key={item._id}>
                    <td><strong>{item.buyerId?.name || 'User'}</strong><small>{item.buyerGlixId || item.buyerId?.glixId}</small></td>
                    <td>{money(item.coins)}</td>
                    <td>{item.paymentMethod || '-'}<small>{item.note || ''}</small></td>
                    <td>{niceDate(item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!transactions.length && <div className="empty">No sales yet.</div>}
          </div>
        </section>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);


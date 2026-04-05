"use client";
import React, { useState, useEffect, useRef } from 'react';
import { Mail, Lock, ArrowRight, Heart, Eye, EyeOff, CheckCircle, Shield } from 'lucide-react';
import { signInWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../../../../lib/firbase-client';
import { message } from 'antd';
import { useRouter } from 'next/navigation';

// ─── OTP Component ─────────────────────────────────────────────────────────────
// Uses ONE hidden real input + CSS grid visual boxes.
// Grid uses `1fr` columns so it ALWAYS fits the container — never overflows.
const OtpInput = ({ value, onChange, disabled }) => {
  const inputRef = useRef(null);
  const filled = value.length;

  const handleChange = (e) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 6);
    onChange(raw);
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) onChange(pasted);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Backspace' && value === '') e.preventDefault();
  };

  return (
    <div
      onClick={() => !disabled && inputRef.current?.focus()}
      style={{ position: 'relative', cursor: 'text', WebkitUserSelect: 'none', userSelect: 'none' }}
    >
      {/* Hidden real input */}
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={value}
        onChange={handleChange}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        maxLength={6}
        style={{
          position: 'absolute',
          opacity: 0,
          width: '100%',
          height: '100%',
          top: 0,
          left: 0,
          cursor: 'text',
          zIndex: 10,
          fontSize: '16px', // prevents iOS zoom-in
        }}
      />

      {/* Visual boxes — CSS grid 1fr so they shrink on small screens */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '6px', width: '100%' }}>
        {Array.from({ length: 6 }).map((_, i) => {
          const digit    = value[i] ?? '';
          const isCursor = i === filled && filled < 6 && !disabled;
          const isFilled = i < filled;

          return (
            <div
              key={i}
              style={{
                aspectRatio: '1 / 1.15',
                maxHeight: '60px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '10px',
                border: `2px solid ${isCursor ? '#e11d48' : isFilled ? '#fda4af' : '#e5e7eb'}`,
                background: isFilled ? '#fff1f2' : isCursor ? '#fff5f6' : '#fff',
                fontSize: 'clamp(16px, 4.5vw, 24px)',
                fontWeight: 700,
                color: '#be123c',
                transition: 'border-color 0.12s, background 0.12s, box-shadow 0.12s',
                boxShadow: isCursor ? '0 0 0 3px #fecdd3' : 'none',
              }}
            >
              {digit || (isCursor
                ? <span style={{
                    display: 'block',
                    width: '2px',
                    height: '1.2em',
                    background: '#e11d48',
                    borderRadius: '1px',
                    animation: 'otpBlink 1s step-end infinite',
                  }}
                />
                : null
              )}
            </div>
          );
        })}
      </div>

      <style>{`
        @keyframes otpBlink {
          0%,100% { opacity:1; }
          50%      { opacity:0; }
        }
      `}</style>
    </div>
  );
};

// ─── Main Login Page ───────────────────────────────────────────────────────────
const LoginPage = () => {
  const [view, setView]                 = useState('login');
  const [email, setEmail]               = useState('');
  const [password, setPassword]         = useState('');
  const [otpValue, setOtpValue]         = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading]           = useState(false);
  const [otpTimer, setOtpTimer]         = useState(0);
  const [canResend, setCanResend]       = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [messageApi, contextHolder]     = message.useMessage();
  const router = useRouter();

  useEffect(() => {
    let t;
    if (otpTimer > 0) {
      t = setInterval(() => setOtpTimer((p) => p - 1), 1000);
    } else {
      setCanResend(true);
    }
    return () => clearInterval(t);
  }, [otpTimer]);

  const showMsg = (type, content) => messageApi.open({ type, content, duration: 3 });

  const checkEmailAndStatus = async () => {
    try {
      const res  = await fetch('/api/auth/check-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Email check failed');
      return { exists: data.exists, status: data.status || 'active' };
    } catch (err) {
      showMsg('error', err.message || 'Error checking email');
      return { exists: false, status: null };
    }
  };

  const sendOtp = async () => {
    try {
      const res  = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to send OTP');
      setIsOtpVerified(false);
      setOtpValue('');
      setOtpTimer(60);
      setCanResend(false);
      showMsg('success', `OTP sent to ${email}`);
      return data.success;
    } catch (err) {
      showMsg('error', err.message || 'Error sending OTP');
      return false;
    }
  };

  const verifyOtp = async () => {
    if (otpValue.length !== 6) { showMsg('warning', 'Please enter the complete 6-digit OTP'); return; }
    setLoading(true);
    try {
      const res  = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: otpValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Verification failed');
      if (data.success) {
        setIsOtpVerified(true);
        showMsg('success', 'OTP verified!');
      } else {
        showMsg('error', 'Invalid OTP. Please try again.');
        setOtpValue('');
      }
    } catch (err) {
      showMsg('error', err.message || 'Error verifying OTP');
    } finally {
      setLoading(false);
    }
  };

  const getDeviceInfo = () => {
    const ua = navigator.userAgent;
    return {
      device:  /mobile/i.test(ua) ? 'Mobile' : 'Desktop',
      os:      ua.match(/\(([^)]+)\)/)?.[1] || 'Unknown OS',
      browser: ua.match(/(chrome|firefox|safari|edge|opera)/i)?.[0] || 'Unknown',
    };
  };

  const saveSession = async (userId, sessionToken) => {
    try {
      const d   = getDeviceInfo();
      const loc = await (await fetch('https://ipapi.co/json/')).json();
      await setDoc(doc(db, 'users', userId, 'sessions', sessionToken), {
        ip: loc.ip,
        location: `${loc.city}, ${loc.region}, ${loc.country_name}`,
        pinCode: loc.postal,
        ...d,
        createdAt: new Date().toISOString(),
        lastActive: new Date().toISOString(),
        sessionToken,
      });
    } catch (err) {
      console.error('Session save error:', err);
    }
  };

  const generateToken = () =>
    'session_' + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);

  const handleEmailSubmit = async () => {
    if (!email) { showMsg('warning', 'Please enter your email'); return; }
    setLoading(true);
    try {
      const chk = await checkEmailAndStatus();
      if (!chk.exists) { showMsg('error', 'Email not found. Contact administrator.'); return; }
      if (chk.status?.toLowerCase() !== 'active') {
        showMsg('error', `Account is ${chk.status}. Contact administrator.`); return;
      }
      const sent = await sendOtp();
      if (sent) setView('loginOtp');
    } finally { setLoading(false); }
  };

  const handleLoginWithPassword = async () => {
    if (!password)     { showMsg('warning', 'Please enter your password'); return; }
    if (!isOtpVerified) { showMsg('warning', 'Please verify OTP first'); return; }
    setLoading(true);
    try {
      const cred    = await signInWithEmailAndPassword(auth, email, password);
      const userDoc = await getDoc(doc(db, 'users', cred.user.uid));
      if (userDoc.exists()) {
        const ud = userDoc.data();
        if (ud.status?.toLowerCase() !== 'active') {
          await auth.signOut();
          showMsg('error', `Account is ${ud.status}. Contact administrator.`); return;
        }
      }
      let token = localStorage.getItem('session_token');
      if (!token) { token = generateToken(); localStorage.setItem('session_token', token); }
      await saveSession(cred.user.uid, token);
      showMsg('success', 'Login successful! Redirecting…');
      setTimeout(() => router.push('/'), 1200);
    } catch (err) {
      const map = {
        'auth/wrong-password':   'Incorrect password.',
        'auth/user-not-found':   'User not found.',
        'auth/user-disabled':    'Account disabled. Contact administrator.',
        'auth/too-many-requests':'Too many attempts. Try again later.',
      };
      showMsg('error', map[err.code] || err.message || 'Login failed.');
    } finally { setLoading(false); }
  };

  const handleForgotPassword = async () => {
    if (!email) { showMsg('warning', 'Please enter your email first'); return; }
    setLoading(true);
    try {
      const chk = await checkEmailAndStatus();
      if (!chk.exists) { showMsg('error', 'Email not found.'); return; }
      if (chk.status?.toLowerCase() !== 'active') {
        showMsg('error', `Account is ${chk.status}. Contact administrator.`); return;
      }
      await sendPasswordResetEmail(auth, email);
      showMsg('success', 'Reset link sent! Check your inbox.');
      setView('resetLinkSent');
    } catch (err) {
      showMsg('error', err.message || 'Failed to send reset link.');
    } finally { setLoading(false); }
  };

  const handleResendOtp = async () => {
    if (!canResend) return;
    setLoading(true);
    try {
      const chk = await checkEmailAndStatus();
      if (chk.status?.toLowerCase() !== 'active') {
        showMsg('error', `Account is ${chk.status}. Contact administrator.`); return;
      }
      await sendOtp();
    } finally { setLoading(false); }
  };

  const timerLabel = `${Math.floor(otpTimer / 60)}:${(otpTimer % 60).toString().padStart(2, '0')}`;

  // Shared spinner
  const Spinner = () => (
    <span style={{
      display: 'inline-block',
      width: '16px', height: '16px',
      border: '2px solid rgba(255,255,255,0.4)',
      borderTopColor: '#fff',
      borderRadius: '50%',
      animation: 'spin 0.7s linear infinite',
    }} />
  );

  return (
    <>
      {contextHolder}
      <div className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 flex items-center justify-center p-3 sm:p-4 md:p-6">

        {/* bg orbs */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-10 left-5 w-64 h-64 bg-rose-300 rounded-full mix-blend-multiply blur-3xl opacity-20 animate-pulse" />
          <div className="absolute bottom-10 right-5 w-64 h-64 bg-orange-300 rounded-full mix-blend-multiply blur-3xl opacity-20 animate-pulse" style={{ animationDelay: '1s' }} />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-pink-300 rounded-full mix-blend-multiply blur-3xl opacity-20 animate-pulse" style={{ animationDelay: '2s' }} />
        </div>

        <div className="w-full max-w-4xl relative z-10">
          <div className="bg-white/95 backdrop-blur-sm rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="grid lg:grid-cols-[2fr_3fr]">

              {/* ── Left brand ── */}
              <div className="bg-gradient-to-br from-rose-600 via-pink-600 to-orange-500 p-6 sm:p-8 text-white flex flex-col justify-center relative overflow-hidden">
                <div className="absolute inset-0 opacity-10 pointer-events-none">
                  <div className="absolute top-8 left-8 w-32 h-32 border-4 border-white rounded-full" />
                  <div className="absolute bottom-8 right-8 w-52 h-52 border-4 border-white rounded-full" />
                </div>
                <div className="relative z-10 space-y-4">
                  <div className="text-center">
                    <h1 className="text-base sm:text-lg font-bold leading-snug mb-1">
                      छत्तीस कोम समाज सेवा संस्थान
                    </h1>
                    <p className="text-sm font-semibold opacity-80">भीनमाल</p>
                  </div>
                  <div className="bg-white/15 rounded-xl p-3 sm:p-4">
                    <div className="flex items-center gap-3">
                      <div className="bg-white/20 p-2 rounded-lg">
                        <Heart className="w-5 h-5" fill="currentColor" />
                      </div>
                      <div>
                        <p className="font-bold text-sm">Admin Portal</p>
                        <p className="text-xs opacity-75">Matrimonial Services</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Right form ── */}
              <div className="p-6 sm:p-8 lg:p-10 flex flex-col justify-center min-h-[400px]">

                {/* STEP 1 — Email */}
                {view === 'login' && (
                  <div className="space-y-5 animate-fadeIn">
                    <div>
                      <h2 className="text-2xl font-bold text-gray-900 mb-1">Welcome Back</h2>
                      <p className="text-sm text-gray-500">Enter your email to continue</p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleEmailSubmit()}
                          className="w-full pl-10 pr-4 py-3 text-sm border-2 border-gray-200 rounded-xl focus:border-rose-500 focus:outline-none transition-colors"
                          placeholder="admin@example.com"
                        />
                      </div>
                    </div>
                    <button
                      onClick={handleEmailSubmit}
                      disabled={loading || !email}
                      className="w-full bg-gradient-to-r from-rose-600 to-orange-500 text-white py-3 rounded-xl text-sm font-semibold hover:from-rose-700 hover:to-orange-600 transition-all flex items-center justify-center gap-2 shadow-lg shadow-rose-200/60 disabled:opacity-50"
                    >
                      {loading ? <><Spinner /> Checking…</> : <>Continue <ArrowRight className="w-4 h-4" /></>}
                    </button>
                    <div className="text-center">
                      <button onClick={handleForgotPassword} className="text-xs text-rose-500 hover:text-rose-700 font-medium">
                        Forgot Password?
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 2 — OTP + Password */}
                {view === 'loginOtp' && (
                  <div className="space-y-5 animate-fadeIn">
                    <div>
                      <button
                        onClick={() => { setView('login'); setOtpValue(''); setIsOtpVerified(false); setOtpTimer(0); }}
                        className="text-rose-500 text-sm font-medium mb-3 flex items-center gap-1 hover:text-rose-700"
                      >
                        ← Change email
                      </button>

                      {!isOtpVerified ? (
                        <>
                          <div className="flex items-center gap-2 mb-1">
                            <Shield className="w-5 h-5 text-rose-500 flex-shrink-0" />
                            <h2 className="text-xl font-bold text-gray-900">Enter OTP</h2>
                          </div>
                          <p className="text-sm text-gray-500">
                            Code sent to <span className="font-semibold text-gray-700">{email}</span>
                          </p>
                          {otpTimer > 0 && (
                            <p className="text-xs text-rose-400 mt-0.5">Expires in {timerLabel}</p>
                          )}
                        </>
                      ) : (
                        <>
                          <h2 className="text-xl font-bold text-gray-900 mb-1">Enter Password</h2>
                          <p className="text-sm text-gray-500">One last step — enter your password</p>
                        </>
                      )}
                    </div>

                    {!isOtpVerified ? (
                      <>
                        {/* ── OTP Input ── */}
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 mb-2.5 uppercase tracking-wider">
                            6-Digit Code
                          </label>
                          <OtpInput value={otpValue} onChange={setOtpValue} disabled={loading} />
                          <p className="text-xs text-gray-400 mt-2">
                            💡 Tap the boxes and type, or just paste your code
                          </p>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <button
                            onClick={handleResendOtp}
                            disabled={!canResend || loading}
                            className="text-gray-400 hover:text-rose-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          >
                            Didn't get it? <span className="text-rose-500 font-semibold">Resend OTP</span>
                          </button>
                          {!canResend && otpTimer > 0 && (
                            <span className="text-gray-400 tabular-nums">Resend in {otpTimer}s</span>
                          )}
                        </div>

                        <button
                          onClick={verifyOtp}
                          disabled={loading || otpValue.length !== 6 || otpTimer <= 0}
                          className="w-full bg-gradient-to-r from-rose-600 to-orange-500 text-white py-3 rounded-xl text-sm font-semibold hover:from-rose-700 hover:to-orange-600 transition-all shadow-lg shadow-rose-200/60 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {loading ? <><Spinner /> Verifying…</> : 'Verify OTP'}
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                          <CheckCircle className="w-5 h-5 text-emerald-500 flex-shrink-0" />
                          <span className="text-sm font-medium text-emerald-700">OTP verified successfully</span>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">
                            Password
                          </label>
                          <div className="relative">
                            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              onKeyDown={(e) => e.key === 'Enter' && handleLoginWithPassword()}
                              autoFocus
                              className="w-full pl-10 pr-11 py-3 text-sm border-2 border-gray-200 rounded-xl focus:border-rose-500 focus:outline-none transition-colors"
                              placeholder="••••••••"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <button
                          onClick={handleLoginWithPassword}
                          disabled={loading || !password}
                          className="w-full bg-gradient-to-r from-rose-600 to-orange-500 text-white py-3 rounded-xl text-sm font-semibold hover:from-rose-700 hover:to-orange-600 transition-all flex items-center justify-center gap-2 shadow-lg shadow-rose-200/60 disabled:opacity-50"
                        >
                          {loading ? <><Spinner /> Signing in…</> : <>Sign In <ArrowRight className="w-4 h-4" /></>}
                        </button>
                      </>
                    )}
                  </div>
                )}

                {/* Reset link sent */}
                {view === 'resetLinkSent' && (
                  <div className="text-center space-y-4 animate-fadeIn">
                    <div className="flex justify-center">
                      <div className="bg-emerald-100 p-4 rounded-full">
                        <CheckCircle className="w-12 h-12 text-emerald-500" />
                      </div>
                    </div>
                    <div>
                      <h2 className="text-2xl font-bold text-gray-900 mb-1">Check Your Email</h2>
                      <p className="text-sm text-gray-500 mb-1">Reset link sent to</p>
                      <p className="text-rose-600 font-semibold break-all">{email}</p>
                      <p className="text-xs text-gray-400 mt-2">Link expires in 1 hour</p>
                    </div>
                    <button onClick={() => setView('login')} className="text-rose-500 hover:text-rose-700 text-sm font-medium">
                      ← Back to login
                    </button>
                  </div>
                )}

              </div>
            </div>
          </div>

          <p className="text-center mt-4 text-gray-400 text-xs">
            © 2025 छत्तीस कोम समाज सेवा संस्थान. All rights reserved.
          </p>
        </div>

        <style>{`
          @keyframes fadeIn {
            from { opacity:0; transform:translateY(8px); }
            to   { opacity:1; transform:translateY(0); }
          }
          @keyframes spin { to { transform: rotate(360deg); } }
          .animate-fadeIn { animation: fadeIn 0.25s ease-out; }
        `}</style>
      </div>
    </>
  );
};

export default LoginPage;
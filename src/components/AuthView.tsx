import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowLeft, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../firebase';
import { ensureUserRecords } from '../services/firestoreService';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OLYMPIAD_GROUPS,
  OLYMPIAD_GROUP_INFO,
} from '../types';
import { deriveStudentCredential } from '../utils/authCredential';

interface AuthViewProps {
  onSuccess: (isAdmin: boolean) => void;
  onBack: () => void;
}

type AuthMode = 'login' | 'register' | 'reset';

export function AuthView({ onSuccess, onBack }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [group, setGroup] = useState('');
  const [email, setEmail] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');
  const [needsLegacyPassword, setNeedsLegacyPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'ইমেইল লগইন চালু করতে Firebase Console > Authentication > Sign-in method থেকে Email/Password সক্রিয় করুন। অথবা উপরের Google লগইন ব্যবহার করুন।';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
      return 'এই ইমেইলে পূর্বের পাসওয়ার্ড দিয়ে অ্যাকাউন্ট তৈরি করা হয়েছিল। সঠিক পাসওয়ার্ড দিন অথবা Google দিয়ে প্রবেশ করুন।';
    }
    if (code === 'auth/user-not-found') {
      return 'এই ইমেইলে কোনো অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে রেজিস্ট্রেশন ট্যাব থেকে নাম, ইমেইল ও গ্রুপ দিয়ে নিবন্ধন করুন।';
    }
    if (code === 'auth/invalid-email') {
      return 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google লগইন পপ-আপ বন্ধ করা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
    }
    return err instanceof Error ? err.message : 'লগইন প্রক্রিয়ায় সমস্যা হয়েছে।';
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const { isAdmin } = await ensureUserRecords(cred.user);
      onSuccess(isAdmin);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMsg('অনুগ্রহ করে আপনার ইমেইল ঠিকানা লিখুন।');
      return;
    }

    if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
      setErrorMsg(
        'অ্যাডমিন অ্যাকাউন্টে প্রবেশের জন্য উপরের "Google অ্যাকাউন্ট দিয়ে প্রবেশ করুন" বাটন ব্যবহার করুন।'
      );
      return;
    }

    setLoading(true);

    try {
      const derivedSecret = await deriveStudentCredential(cleanEmail, firebaseConfig.projectId);

      if (mode === 'login') {
        const secretToUse =
          needsLegacyPassword && legacyPassword ? legacyPassword : derivedSecret;
        try {
          const cred = await signInWithEmailAndPassword(auth, cleanEmail, secretToUse);
          const { isAdmin } = await ensureUserRecords(cred.user);
          onSuccess(isAdmin);
          return;
        } catch (err) {
          const code = (err as { code?: string })?.code || '';
          if (
            (code === 'auth/wrong-password' || code === 'auth/invalid-credential') &&
            !needsLegacyPassword
          ) {
            setNeedsLegacyPassword(true);
            setErrorMsg(
              'এই ইমেইলটি পূর্বে পাসওয়ার্ড দিয়ে নিবন্ধিত হয়েছিল। অনুগ্রহ করে নিচের ঘরে আগের পাসওয়ার্ড দিন অথবা Google দিয়ে প্রবেশ করুন।'
            );
            return;
          }
          throw err;
        }
      } else if (mode === 'register') {
        const cleanName = name.trim();
        if (!cleanName) {
          setErrorMsg('আপনার পূর্ণ নাম লিখুন।');
          return;
        }
        if (!group) {
          setErrorMsg('অনুগ্রহ করে আপনার অলিম্পিয়াড গ্রুপ নির্বাচন করুন।');
          return;
        }

        try {
          window.localStorage.setItem(
            `hho_reg_meta_${cleanEmail}`,
            JSON.stringify({
              name: cleanName,
              institution: institution.trim(),
              group,
            })
          );
        } catch {
          // ignore storage errors
        }

        try {
          const cred = await createUserWithEmailAndPassword(auth, cleanEmail, derivedSecret);
          await updateProfile(cred.user, { displayName: cleanName });
          const { isAdmin } = await ensureUserRecords(cred.user, {
            name: cleanName,
            institution: institution.trim(),
            group,
          });
          onSuccess(isAdmin);
          return;
        } catch (err) {
          const code = (err as { code?: string })?.code || '';
          if (code === 'auth/email-already-in-use') {
            try {
              const cred = await signInWithEmailAndPassword(auth, cleanEmail, derivedSecret);
              const { isAdmin } = await ensureUserRecords(cred.user);
              onSuccess(isAdmin);
              return;
            } catch (signInErr) {
              const signInCode = (signInErr as { code?: string })?.code || '';
              if (
                signInCode === 'auth/wrong-password' ||
                signInCode === 'auth/invalid-credential'
              ) {
                setMode('login');
                setNeedsLegacyPassword(true);
                setErrorMsg(
                  'এই ইমেইল দিয়ে পূর্বে পাসওয়ার্ডসহ অ্যাকাউন্ট তৈরি হয়েছিল। লগইন করতে পাসওয়ার্ড দিন অথবা Google দিয়ে প্রবেশ করুন।'
                );
                return;
              }
              throw signInErr;
            }
          }
          throw err;
        }
      } else {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg('পাসওয়ার্ড রিসেট করার লিংক আপনার ইমেইলে পাঠানো হয়েছে।');
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="max-w-md mx-auto px-4 py-10 sm:py-16">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#075B46] hover:text-[#063D32] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        হোমপেজে ফিরে যান
      </button>

      <div className="bg-white rounded-2xl border border-[#075B46]/12 shadow-sm p-6 sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#063D32]">
            {mode === 'login' && 'অ্যাকাউন্টে লগইন করুন'}
            {mode === 'register' && 'নতুন শিক্ষার্থী রেজিস্ট্রেশন'}
            {mode === 'reset' && 'পাসওয়ার্ড পুনরুদ্ধার'}
          </h1>
          <p className="text-sm text-[#202923]/70 mt-1">
            হাসানাহ হাদিস অলিম্পিয়াড ২০২৭ প্রস্তুতি প্ল্যাটফর্ম
          </p>
        </div>

        {/* Mode Switch Tabs */}
        {mode !== 'reset' && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F8F8F2] rounded-xl mb-6 border border-[#075B46]/10">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`py-2 px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-[#063D32] shadow-sm'
                  : 'text-[#202923]/70 hover:text-[#063D32]'
              }`}
            >
              লগইন
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setNeedsLegacyPassword(false);
                setLegacyPassword('');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`py-2 px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-[#063D32] shadow-sm'
                  : 'text-[#202923]/70 hover:text-[#063D32]'
              }`}
            >
              রেজিস্ট্রেশন
            </button>
          </div>
        )}

        {/* Primary Google Sign-in */}
        {mode !== 'reset' && (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 rounded-xl border border-[#075B46]/25 bg-[#F8F8F2] hover:bg-[#075B46]/8 text-[#063D32] font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Google অ্যাকাউন্ট দিয়ে প্রবেশ করুন
            </button>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#075B46]/12" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-3 bg-white text-[#202923]/55">
                  অথবা পাসওয়ার্ড ছাড়াই ইমেইল ব্যবহার করুন
                </span>
              </div>
            </div>
          </>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
          >
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#075B46]" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-medium text-[#202923] mb-1.5"
                >
                  পূর্ণ নাম *
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="যেমন: আবদুল্লাহ আল মামুন"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 bg-white text-sm focus:outline-none focus:border-[#075B46]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-institution"
                  className="block text-sm font-medium text-[#202923] mb-1.5"
                >
                  মাদরাসা / শিক্ষা প্রতিষ্ঠানের নাম (ঐচ্ছিক)
                </label>
                <input
                  id="auth-institution"
                  type="text"
                  maxLength={160}
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="আপনার মাদরাসা বা প্রতিষ্ঠানের নাম"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 bg-white text-sm focus:outline-none focus:border-[#075B46]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-group"
                  className="block text-sm font-medium text-[#202923] mb-1.5"
                >
                  অলিম্পিয়াড গ্রুপ *
                </label>
                <select
                  id="auth-group"
                  required
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 bg-white text-sm focus:outline-none focus:border-[#075B46]"
                >
                  <option value="">গ্রুপ নির্বাচন করুন...</option>
                  {OLYMPIAD_GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {g} — {OLYMPIAD_GROUP_INFO[g].eligibility}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-[#202923]/65 leading-relaxed">
                  {OLYMPIAD_GROUPS.map((g) => `${g}: ${OLYMPIAD_GROUP_INFO[g].eligibility}`).join(' | ')}
                </p>
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-sm font-medium text-[#202923] mb-1.5"
            >
              ইমেইল ঠিকানা *
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#202923]/40 absolute left-3.5 top-3" />
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (needsLegacyPassword) {
                    setNeedsLegacyPassword(false);
                    setLegacyPassword('');
                  }
                }}
                placeholder="student@example.com"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#075B46]/20 bg-white text-sm focus:outline-none focus:border-[#075B46]"
              />
            </div>
          </div>

          {mode === 'login' && needsLegacyPassword && (
            <div>
              <label
                htmlFor="auth-legacy-password"
                className="block text-sm font-medium text-[#202923] mb-1.5"
              >
                পূর্বের পাসওয়ার্ড *
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#202923]/40 absolute left-3.5 top-3" />
                <input
                  id="auth-legacy-password"
                  type="password"
                  required
                  value={legacyPassword}
                  onChange={(e) => setLegacyPassword(e.target.value)}
                  placeholder="আপনার আগের পাসওয়ার্ড লিখুন"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#075B46]/20 bg-white text-sm focus:outline-none focus:border-[#075B46]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl bg-[#075B46] text-white font-semibold text-sm hover:bg-[#063D32] transition-colors disabled:opacity-60 cursor-pointer"
          >
            {loading
              ? 'অপেক্ষা করুন...'
              : mode === 'login'
              ? 'লগইন করুন'
              : mode === 'register'
              ? 'রেজিস্ট্রেশন সম্পন্ন করুন'
              : 'রিসেট লিংক পাঠান'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-[#075B46]/10 space-y-2 text-xs text-[#202923]/70">
          {mode !== 'reset' ? (
            <p className="leading-relaxed">
              কোনো পাসওয়ার্ড বা ইমেইল ভেরিফিকেশনের প্রয়োজন নেই। একবার লগইন করলে লগআউট না করা পর্যন্ত এই ডিভাইসে লগইন থাকবে।
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className="text-[#075B46] font-medium hover:underline cursor-pointer"
            >
              লগইনে ফিরে যান
            </button>
          )}
          {mode === 'login' && needsLegacyPassword && (
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className="text-[#075B46] font-medium hover:underline cursor-pointer"
            >
              পাসওয়ার্ড ভুলে গেছেন?
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

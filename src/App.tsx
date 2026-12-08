import { onAuthStateChanged, signOut } from 'firebase/auth';
import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomePage } from './components/HomePage';
import { MeritListView } from './components/MeritListView';
import { Navbar, type AppView } from './components/Navbar';
import { QuizEngine } from './components/QuizEngine';
import { StudentDashboard } from './components/StudentDashboard';
import { auth } from './firebase';
import {
  DEFAULT_PLATFORM_SETTINGS,
  ensureUserRecords,
  fetchFinalizedAttempts,
  fetchHomepageStats,
  fetchPlatformSettings,
  fetchPublishedExams,
  fetchStudentAttempts,
} from './services/firestoreService';
import type { Attempt, Exam, PlatformSettings, UserProfile } from './types';

function AppShell() {
  const [view, setView] = useState<AppView>('home');
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [publishedExams, setPublishedExams] = useState<Exam[]>([]);
  const [finalizedAttempts, setFinalizedAttempts] = useState<Attempt[]>([]);
  const [myAttempts, setMyAttempts] = useState<Attempt[]>([]);
  const [stats, setStats] = useState({
    registeredStudents: 0,
    publishedQuizzes: 0,
    completedExams: 0,
    participatingStudents: 0,
  });
  const [loadingPublic, setLoadingPublic] = useState(true);

  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [activeAttemptForReview, setActiveAttemptForReview] = useState<Attempt | null>(null);
  const [pendingExamAfterAuth, setPendingExamAfterAuth] = useState<Exam | null>(null);

  const loadPublicData = useCallback(async () => {
    setLoadingPublic(true);
    try {
      const [loadedSettings, exams, attempts] = await Promise.all([
        fetchPlatformSettings(),
        fetchPublishedExams(),
        fetchFinalizedAttempts(),
      ]);
      setSettings(loadedSettings);
      setPublishedExams(exams);
      setFinalizedAttempts(attempts);
      const hpStats = await fetchHomepageStats(attempts, exams.length);
      setStats(hpStats);
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  const loadUserAttempts = useCallback(async (uid: string) => {
    const list = await fetchStudentAttempts(uid);
    setMyAttempts(list);
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUserProfile(null);
        setIsAdmin(false);
        setMyAttempts([]);
        setAuthReady(true);
        return;
      }
      if (!fbUser.emailVerified) {
        setUserProfile(null);
        setIsAdmin(false);
        setMyAttempts([]);
        setAuthReady(true);
        return;
      }

      try {
        const { profile, isAdmin: adminFlag } = await ensureUserRecords(fbUser);
        setUserProfile(profile);
        setIsAdmin(adminFlag);
        await loadUserAttempts(fbUser.uid);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [loadUserAttempts]);

  const handleStartQuiz = (exam: Exam) => {
    if (!userProfile) {
      setPendingExamAfterAuth(exam);
      setView('auth');
      return;
    }
    const existing = myAttempts.find((a) => a.examId === exam.examId) || null;
    setActiveExam(exam);
    setActiveAttemptForReview(existing);
    setView('exam');
  };

  const handleViewResult = (exam: Exam, attempt: Attempt) => {
    setActiveExam(exam);
    setActiveAttemptForReview(attempt);
    setView('exam');
  };

  const handleAuthSuccess = async (adminFlag: boolean) => {
    const fbUser = auth.currentUser;
    if (fbUser && fbUser.emailVerified) {
      const { profile } = await ensureUserRecords(fbUser);
      setUserProfile(profile);
      setIsAdmin(adminFlag);
      await loadUserAttempts(fbUser.uid);
      if (pendingExamAfterAuth) {
        const exam = pendingExamAfterAuth;
        setPendingExamAfterAuth(null);
        setActiveExam(exam);
        setActiveAttemptForReview(null);
        setView('exam');
        return;
      }
    }
    setView(adminFlag ? 'admin' : 'student');
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setUserProfile(null);
    setIsAdmin(false);
    setMyAttempts([]);
    setView('home');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F8F2] text-[#202923]">
      {view !== 'exam' && (
        <Navbar
          currentView={view}
          onNavigate={(v) => {
            if (v === 'admin' && !isAdmin) {
              setView(userProfile ? 'student' : 'auth');
              return;
            }
            if (v === 'student' && !userProfile) {
              setView('auth');
              return;
            }
            setView(v);
          }}
          isSignedIn={Boolean(userProfile)}
          isAdmin={isAdmin}
        />
      )}

      <div className="flex-1">
        {(view === 'home' || view === 'quizzes' || view === 'about') && (
          <HomePage
            settings={settings}
            stats={stats}
            exams={publishedExams}
            finalizedAttempts={finalizedAttempts}
            loading={loadingPublic}
            onStartQuiz={handleStartQuiz}
            onNavigate={setView}
            focusSection={view}
          />
        )}

        {view === 'merit' && (
          <MeritListView
            exams={publishedExams}
            attempts={finalizedAttempts}
            settings={settings}
            currentUserId={userProfile?.uid}
            currentUserGroup={userProfile?.group}
          />
        )}

        {view === 'auth' && (
          <AuthView
            onSuccess={handleAuthSuccess}
            onBack={() => {
              setPendingExamAfterAuth(null);
              setView('home');
            }}
          />
        )}

        {view === 'student' && authReady && userProfile && (
          <StudentDashboard
            user={userProfile}
            isAdmin={isAdmin}
            exams={publishedExams}
            myAttempts={myAttempts}
            finalizedAttempts={finalizedAttempts}
            settings={settings}
            onStartExam={handleStartQuiz}
            onViewResult={handleViewResult}
            onNavigate={setView}
            onProfileUpdated={async () => {
              if (auth.currentUser) {
                const { profile } = await ensureUserRecords(auth.currentUser);
                setUserProfile(profile);
              }
            }}
            onSignOut={handleSignOut}
          />
        )}

        {view === 'admin' && authReady && userProfile && isAdmin && (
          <AdminDashboard
            adminUser={userProfile}
            settings={settings}
            finalizedAttempts={finalizedAttempts}
            onRefreshPublicData={loadPublicData}
          />
        )}

        {view === 'exam' && activeExam && userProfile && (
          <QuizEngine
            exam={activeExam}
            user={userProfile}
            initialAttempt={activeAttemptForReview}
            onExit={() => {
              setActiveExam(null);
              setActiveAttemptForReview(null);
              setView('student');
            }}
            onAttemptFinalized={async () => {
              await Promise.all([loadPublicData(), loadUserAttempts(userProfile.uid)]);
            }}
          />
        )}
      </div>

      {view !== 'exam' && (
        <footer className="bg-white border-t border-[#075B46]/12 py-6 px-4 sm:px-6 text-xs sm:text-sm text-[#202923]/70">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
            <p>© ২০২৭ হাসানাহ হাদিস অলিম্পিয়াড প্রস্তুতি প্ল্যাটফর্ম</p>
            <div className="flex items-center gap-5">
              <a
                href="https://hasanaholympiad.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#075B46] font-medium hover:underline"
              >
                hasanaholympiad.com
              </a>
              <button
                type="button"
                onClick={() => setView('merit')}
                className="hover:text-[#075B46] cursor-pointer"
              >
                মেরিট লিস্ট
              </button>
              <button
                type="button"
                onClick={() => setView('about')}
                className="hover:text-[#075B46] cursor-pointer"
              >
                সম্পর্কে
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}

import { CalendarClock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { computeCountdown } from '../utils/countdown';

interface CountdownWidgetProps {
  title: string;
  targetDateIso: string;
  compact?: boolean;
}

export function CountdownWidget({
  title,
  targetDateIso,
  compact = false,
}: CountdownWidgetProps) {
  const [snapshot, setSnapshot] = useState(() => computeCountdown(targetDateIso));

  useEffect(() => {
    setSnapshot(computeCountdown(targetDateIso));
    const timer = window.setInterval(() => {
      setSnapshot(computeCountdown(targetDateIso));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [targetDateIso]);

  const units = [
    { label: 'দিন', value: snapshot.days },
    { label: 'ঘণ্টা', value: snapshot.hours },
    { label: 'মিনিট', value: snapshot.minutes },
    { label: 'সেকেন্ড', value: snapshot.seconds },
  ];

  const formattedTargetDate = snapshot.isValidDate
    ? new Date(targetDateIso).toLocaleDateString('bn-BD', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'তারিখ নির্ধারিত হয়নি';

  return (
    <div
      className={`bg-white rounded-2xl border border-[#075B46]/12 shadow-sm ${
        compact ? 'p-5' : 'p-6 sm:p-8'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#075B46]/10 text-[#075B46] flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#075B46]">আসন্ন পরীক্ষা</p>
            <h3 className="text-lg sm:text-xl font-bold text-[#063D32] leading-snug">
              {title}
            </h3>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-[#202923]/65 tabular-nums">
          {formattedTargetDate}
        </p>
      </div>

      {!snapshot.isValidDate ? (
        <p className="text-sm text-[#202923]/70 py-3">
          পরীক্ষার সময়সূচি শীঘ্রই ঘোষণা করা হবে।
        </p>
      ) : snapshot.isExpired ? (
        <div className="rounded-xl bg-[#F8F8F2] border border-[#D6AD55]/40 px-4 py-3 text-sm font-medium text-[#063D32]">
          নির্ধারিত পরীক্ষার সময় অতিক্রান্ত হয়েছে। পরবর্তী পরীক্ষার সময়সূচি অ্যাডমিন কর্তৃক আপডেট করা হবে।
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2.5 sm:gap-4">
          {units.map((u) => (
            <div
              key={u.label}
              className="rounded-xl bg-[#F8F8F2] border border-[#075B46]/10 py-3 sm:py-4 px-2 text-center"
            >
              <div className="text-2xl sm:text-3xl font-bold text-[#075B46] font-mono tabular-nums leading-none mb-1.5">
                {String(u.value).padStart(2, '0')}
              </div>
              <div className="text-xs sm:text-sm font-medium text-[#202923]/75">
                {u.label}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

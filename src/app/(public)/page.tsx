import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

import HeroSection from "@/features/tips/components/HeroSection";
import InfiniteTicker from "@/features/tips/components/InfiniteTicker";
import HowItWorks from "@/features/tips/components/HowItWorks";
import TopTipsters from "@/features/tips/components/TopTipsters";
import TipCard from "@/features/tips/components/TipCard";
import LiveScoreTicker from "@/features/live-scores/components/LiveScoreTicker";
import { Flame, ArrowRight } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface Tip {
  id: string;
  punter_name: string | null;
  total_odds: number | null;
  created_at: string;
  booking_code: string;
  punter_avatar_url: string | null;
  card_title: string | null;
}

export default async function HomePage() {
  const supabase = await createClient();
  const cookieStore = await cookies();

  // 1. CHECK ACCESS GATE
  const gateToken = cookieStore.get("gate_token")?.value;
  let hasAccess = false;

  if (gateToken) {
    const { data: gateAccess, error: gateError } = await supabase
      .from("gate_access")
      .select("id")
      .eq("session_token", gateToken)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (gateError) {
      console.error("Gate verification error:", gateError.message);
    }
    hasAccess = !!gateAccess;
  }

  // 2. FETCH RECENT ACTIVE TIPS
  const { data, error: tipsError } = await supabase
    .from("tips")
    .select(
      "id, punter_name, total_odds, created_at, booking_code, punter_avatar_url, card_title"
    )
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(3);

  const tips: Tip[] = data ?? [];

  if (tipsError) {
    console.error("Recent tips fetch failed:", tipsError.message);
  }

  return (
    <main className="min-h-screen pb-20 overflow-x-hidden bg-bg-deep">
      
      {/* 1. Hero Section */}
      <HeroSection />

      {/* 2. Infinite Winning Tickets (Social Proof) */}
      <InfiniteTicker />

      {/* 3. Live Scores (Engagement) */}
      

      {/* 4. Recent Tips (Core Value) */}
      <section className="relative max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
        
        {/* Subtle Background Glow for the Tips Section */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[500px] bg-brand-green/5 blur-[120px] rounded-full pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10 border-b border-gray-800 pb-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-brand-red/10 border border-brand-red/20">
                <Flame className="text-brand-red w-4 h-4 animate-pulse" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-surface-white tracking-tight">
                Recent Tips
              </h2>
            </div>
            <p className="text-text-muted text-sm max-w-md">
              Hand-picked, verified Bet9ja booking codes from our top predictors. 
            </p>
          </div>

          {!hasAccess ? (
            <Link
              href="/gate"
              className="inline-flex items-center gap-2 text-bg-deep bg-brand-yellow hover:bg-yellow-500 px-5 py-2.5 rounded-xl text-sm font-bold transition-all shadow-[0_0_20px_rgba(253,185,19,0.3)] hover:scale-105"
            >
              Unlock Codes <ArrowRight size={16} />
            </Link>
          ) : (
            <Link
              href="/tips"
              className="inline-flex items-center gap-2 text-brand-green hover:text-brand-green-dark text-sm font-bold transition-colors bg-brand-green/10 px-5 py-2.5 rounded-xl border border-brand-green/20"
            >
              View All Tips <ArrowRight size={16} />
            </Link>
          )}
        </div>

        {/* Tips Grid */}
        <div className="relative z-10">
          {tipsError ? (
            <div className="text-center py-12 text-brand-red bg-bg-slate rounded-2xl border border-brand-red/20">
              <p className="font-bold">Unable to load recent tips.</p>
              <p className="text-sm mt-1 text-text-muted">Please try again later.</p>
            </div>
          ) : tips.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {tips.map((tip) => (
                <TipCard
                  key={tip.id}
                  user={tip.punter_name || "Unknown"}
                  odds={tip.total_odds?.toString() || "0"}
                  date={new Date(tip.created_at).toLocaleDateString("en-GB")}
                  code={tip.booking_code || ""}
                  avatarUrl={tip.punter_avatar_url || undefined}
                  cardTitle={tip.card_title || "Multiple"}
                  isVerified={true}
                  isLocked={!hasAccess}
                />
              ))}
            </div>
          ) : (
            <div className="text-center py-16 bg-bg-slate rounded-2xl border border-gray-700/50">
              <Flame className="w-12 h-12 mx-auto mb-4 text-gray-600" />
              <h3 className="text-surface-white font-bold text-lg mb-1">
                No Active Tips Yet
              </h3>
              <p className="text-text-muted text-sm">
                Check back soon for today's verified booking codes.
              </p>
            </div>
          )}
        </div>
      </section>

      <LiveScoreTicker />

      {/* 5. How It Works (Education) */}
      <HowItWorks />

      {/* 6. Top Tipsters (Leaderboard) */}
      <TopTipsters />
      
    </main>
  );
}

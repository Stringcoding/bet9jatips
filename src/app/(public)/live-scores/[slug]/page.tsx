import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import {
  ArrowLeft,
  Trophy,
  BarChart2,
  AlertCircle,
  Flame,
} from "lucide-react";
import { notFound } from "next/navigation";
import MatchIncidentsAccordion, {
  type MatchIncident,
} from "./MatchIncidentsAccordion";

export const dynamic = "force-dynamic";

interface NormalizedStat {
  label: string;
  home: number | string;
  away: number | string;
  homePct: number;
  awayPct: number;
  suffix: string;
}

function normalizeStats(rawStats: any[]): NormalizedStat[] {
  if (!rawStats || rawStats.length !== 2) return [];

  const homeStats = rawStats[0]?.statistics || [];
  const awayStats = rawStats[1]?.statistics || [];

  return homeStats.map((hStat: any) => {
    const aStat = awayStats.find((a: any) => a.type === hStat.type);
    
    const parseVal = (val: any) => {
      if (typeof val === "string") {
        return parseFloat(val.replace("%", "")) || 0;
      }
      return Number(val) || 0;
    };

    const homeVal = parseVal(hStat.value);
    const awayVal = parseVal(aStat ? aStat.value : 0);
    const total = homeVal + awayVal;

    const homePct = total === 0 ? 50 : (homeVal / total) * 100;
    const awayPct = total === 0 ? 50 : (awayVal / total) * 100;

    const hasPercentSign = typeof hStat.value === "string" && hStat.value.includes("%");
    const suffix = hasPercentSign || hStat.type.toLowerCase().includes("possession") ? "%" : "";

    return {
      label: hStat.type,
      home: homeVal,
      away: awayVal,
      homePct,
      awayPct,
      suffix,
    };
  });
}

function normalizeIncidents(rawEvents: any[], homeTeamId: number, awayTeamId: number): MatchIncident[] {
  if (!Array.isArray(rawEvents)) return [];

  return rawEvents.map((ev: any) => ({
    time: ev.time?.elapsed || 0,
    type: ev.type,
    type_id: 0, 
    side: ev.team?.id === homeTeamId ? "home" : "away",
    player: ev.player?.name || "",
    player_in: ev.assist?.name || "",
    player_out: "",
    is_card: ev.type === "Card",
    is_sub: ev.type === "subst",
  })).sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
}

// Sportsbook-style split statistic bar
const StatBar = ({
  label,
  home,
  away,
  homePct,
  awayPct,
  suffix,
}: NormalizedStat) => {
  const homeVal = parseFloat(String(home)) || 0;
  const awayVal = parseFloat(String(away)) || 0;
  const homeLeading = homeVal > awayVal;
  const awayLeading = awayVal > homeVal;

  return (
    <div className="py-2.5 border-b border-gray-700/50 last:border-none">
      <div className="flex justify-between items-center text-xs sm:text-sm font-bold mb-1.5 tabular-nums">
        <span className={homeLeading ? "text-brand-green" : "text-text-muted"}>
          {homeVal}{suffix}
        </span>
        <span className="text-text-muted text-[11px] font-semibold uppercase tracking-wider text-center px-2">
          {label}
        </span>
        <span className={awayLeading ? "text-brand-yellow" : "text-text-muted"}>
          {awayVal}{suffix}
        </span>
      </div>

      <div className="flex h-1.5 w-full rounded-sm overflow-hidden bg-bg-deep gap-0.5">
        <div
          className={`h-full transition-all duration-500 rounded-l-sm ${
            homeLeading ? "bg-brand-green" : "bg-gray-600"
          }`}
          style={{ width: `${homePct}%` }}
        />
        <div
          className={`h-full transition-all duration-500 rounded-r-sm ${
            awayLeading ? "bg-brand-yellow" : "bg-gray-600"
          }`}
          style={{ width: `${awayPct}%` }}
        />
      </div>
    </div>
  );
};

export default async function MatchDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const resolvedParams = await params;
  const matchId = resolvedParams.slug; // This is now a string number like "123456"

  const supabase = await createClient();
  const { data: match } = await supabase
    .from("live_scores")
    .select("*")
    .eq("id", matchId)
    .single();

  if (!match) {
    notFound();
  }

  let stats: NormalizedStat[] = [];
  let incidents: MatchIncident[] = [];
  let apiMatch: any = null;

  // Fetch Stats & Events from API-Football
  const apiKey = process.env.API_FOOTBALL_KEY;
  if (apiKey) {
    try {
      // We fetch both stats and events in parallel
      const [statsRes, eventsRes] = await Promise.all([
        fetch(`https://v3.football.api-sports.io/fixtures/statistics?fixture=${matchId}`, {
          headers: { "x-apisports-key": apiKey },
          cache: "no-store",
        }),
        fetch(`https://v3.football.api-sports.io/fixtures/events?fixture=${matchId}`, {
          headers: { "x-apisports-key": apiKey },
          cache: "no-store",
        })
      ]);

      if (statsRes.ok) {
        const statsJson = await statsRes.json();
        stats = normalizeStats(statsJson.response || []);
      }

      if (eventsRes.ok) {
        const eventsJson = await eventsRes.json();
        // We need to know which team is home to map sides correctly
        const fixtureRes = await fetch(`https://v3.football.api-sports.io/fixtures?id=${matchId}`, {
            headers: { "x-apisports-key": apiKey },
            cache: "no-store",
        });
        if (fixtureRes.ok) {
            const fixtureJson = await fixtureRes.json();
            const homeId = fixtureJson.response[0]?.teams?.home?.id;
            const awayId = fixtureJson.response[0]?.teams?.away?.id;
            incidents = normalizeIncidents(eventsJson.response || [], homeId, awayId);
        }
      }
    } catch (error) {
      console.error("Failed to fetch match details", error);
    }
  }

  // Fallback logic for live score/minute if the DB record is slightly stale
  const liveHomeScore = match.home_score;
  const liveAwayScore = match.away_score;
  const liveMinute = match.minute;

  const isFinished = liveMinute === "FT";
  const isHalfTime = liveMinute === "HT";
  const isLive = !isFinished && !isHalfTime && match.status !== "scheduled";

  const statusBadgeText = isFinished
    ? "FT"
    : isHalfTime
    ? "HT"
    : match.status === "scheduled"
    ? "SOON"
    : String(liveMinute).endsWith("'")
    ? String(liveMinute)
    : `${liveMinute}'`;

  return (
    <div className="min-h-screen bg-bg-deep text-surface-white pt-4 pb-16 selection:bg-brand-green selection:text-white font-sans">
      <div className="w-full max-w-2xl mx-auto px-3 sm:px-5">
        
        {/* Top Navigation Bar */}
        <div className="flex items-center justify-between mb-4">
          <Link
            href="/live-scores"
            className="inline-flex items-center gap-2 text-text-muted hover:text-surface-white bg-bg-slate hover:bg-gray-700 border border-gray-700/50 px-3 py-1.5 rounded-lg transition-all text-xs font-semibold tracking-wide"
          >
            <ArrowLeft size={14} className="text-brand-green" />
            <span>Live Center</span>
          </Link>

          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-text-muted">
            <Flame size={13} className="text-brand-yellow" />
            <span>Match Tracker</span>
          </div>
        </div>

        {/* Scoreboard Card */}
        <div className="bg-bg-slate rounded-xl border border-gray-700/50 overflow-hidden shadow-2xl mb-5">
          <div className="bg-bg-slate bg-gradient-to-r from-bg-deep/50 to-bg-slate px-4 py-2.5 border-b border-gray-700/50 flex justify-between items-center">
            <div className="flex items-center gap-2 truncate pr-2">
              <div className="w-5 h-5 rounded-full bg-bg-deep border border-gray-700/50 flex items-center justify-center shrink-0 overflow-hidden p-0.5">
                {match.country_logo ? (
                  <img
                    src={match.country_logo}
                    alt="Country"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <Trophy size={12} className="text-brand-yellow shrink-0" />
                )}
              </div>

              <span className="text-surface-white font-bold uppercase tracking-wider text-[11px] sm:text-xs truncate">
                {match.league}
              </span>
            </div>

            <div
              className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-extrabold tracking-wide shrink-0 ${
                isLive
                  ? "bg-brand-green/20 text-brand-green border border-brand-green/40"
                  : isHalfTime
                  ? "bg-brand-yellow/15 text-brand-yellow border border-brand-yellow/30"
                  : "bg-gray-800 text-text-muted border border-gray-700"
              }`}
            >
              {isLive && (
                <span className="w-1.5 h-1.5 rounded-full bg-brand-green animate-pulse" />
              )}
              <span>{isLive ? `LIVE • ${statusBadgeText}` : statusBadgeText}</span>
            </div>
          </div>

          <div className="relative p-5 sm:p-7 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-green/10 via-bg-slate to-bg-slate">
            <div className="grid grid-cols-3 items-center gap-2 sm:gap-4">
              
              {/* Home Team */}
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 sm:w-16 sm:h-16 bg-bg-deep rounded-full flex items-center justify-center border border-gray-700/50 mb-2.5 p-2 shadow-lg">
                  {match.home_logo ? (
                    <img
                      src={match.home_logo}
                      alt={match.home_team}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-lg font-black text-brand-green">
                      {match.home_team.charAt(0)}
                    </span>
                  )}
                </div>
                <h1 className="text-xs sm:text-sm font-extrabold text-surface-white leading-snug line-clamp-2">
                  {match.home_team}
                </h1>
                <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold mt-0.5">
                  Home
                </span>
              </div>

              {/* Center Score Box */}
              <div className="flex flex-col items-center justify-center">
                <div className="bg-bg-deep border border-gray-700/50 rounded-xl px-3.5 py-2 sm:px-5 sm:py-3 shadow-inner flex items-center gap-2 sm:gap-3 tabular-nums">
                  <span
                    className={`text-3xl sm:text-4xl font-black ${
                      liveHomeScore > liveAwayScore
                        ? "text-brand-green"
                        : "text-surface-white"
                    }`}
                  >
                    {match.status === "scheduled" ? "-" : liveHomeScore}
                  </span>
                  <span className="text-text-muted text-xl sm:text-2xl font-bold">
                    -
                  </span>
                  <span
                    className={`text-3xl sm:text-4xl font-black ${
                      liveAwayScore > liveHomeScore
                        ? "text-brand-yellow"
                        : "text-surface-white"
                    }`}
                  >
                    {match.status === "scheduled" ? "-" : liveAwayScore}
                  </span>
                </div>

                <span className="mt-2 text-[10px] font-bold uppercase tracking-widest text-text-muted">
                  {isFinished
                    ? "Full Time"
                    : isHalfTime
                    ? "Half Time"
                    : match.status === "scheduled"
                    ? "Upcoming"
                    : "In-Play"}
                </span>
              </div>

              {/* Away Team */}
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 sm:w-16 sm:h-16 bg-bg-deep rounded-full flex items-center justify-center border border-gray-700/50 mb-2.5 p-2 shadow-lg">
                  {match.away_logo ? (
                    <img
                      src={match.away_logo}
                      alt={match.away_team}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-lg font-black text-brand-yellow">
                      {match.away_team.charAt(0)}
                    </span>
                  )}
                </div>
                <h2 className="text-xs sm:text-sm font-extrabold text-surface-white leading-snug line-clamp-2">
                  {match.away_team}
                </h2>
                <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold mt-0.5">
                  Away
                </span>
              </div>

            </div>
          </div>
        </div>

        {/* Collapsible Match Incidents / Timeline Panel (Collapsed by Default) */}
        <MatchIncidentsAccordion
          incidents={incidents}
          homeTeam={match.home_team}
          awayTeam={match.away_team}
        />

        {/* Match Statistics Panel */}
        <div className="bg-bg-slate rounded-xl border border-gray-700/50 overflow-hidden shadow-xl">
          <div className="bg-bg-slate px-4 py-3 border-b border-gray-700/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-1 h-4 bg-brand-green rounded-full" />
              <BarChart2 className="text-brand-green w-4 h-4" />
              <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-surface-white">
                Match Statistics ({stats.length})
              </h3>
            </div>

            <div className="flex items-center gap-3 text-[10px] font-bold uppercase text-text-muted">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-brand-green" /> Home
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-brand-yellow" /> Away
              </span>
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {stats.length === 0 ? (
              <div className="text-center py-8 bg-bg-deep/50 rounded-lg border border-gray-700/30">
                <AlertCircle className="w-7 h-7 text-text-muted mx-auto mb-2" />
                <p className="text-text-muted text-xs font-semibold">
                  Live match stats unavailable
                </p>
                <p className="text-gray-500 text-[11px] mt-0.5">
                  This feed does not return detailed match stats for this fixture.
                </p>
              </div>
            ) : (
              <div className="flex flex-col">
                {stats.map((stat, index) => (
                  <StatBar key={`${stat.label}-${index}`} {...stat} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="mt-6 text-center">
          <p className="text-[11px] text-text-muted">
            Real-time match feed powered by{" "}
            <a
              href="https://www.api-football.com/"
              rel="dofollow"
              className="text-brand-green hover:text-brand-green-dark font-semibold transition-colors"
            >
              API-Football
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

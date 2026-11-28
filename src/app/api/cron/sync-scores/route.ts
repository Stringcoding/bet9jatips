import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function isFinishedMatch(match: any): boolean {
  const status = String(match?.status || "").toLowerCase();
  const statusText = String(match?.status_text || "").toLowerCase();
  return (
    status === "finished" ||
    status === "ended" ||
    status === "ft" ||
    statusText === "finished" ||
    statusText === "ft"
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const querySecret = searchParams.get("secret");
  const authHeader = request.headers.get("authorization");

  const cronSecret = process.env.CRON_SECRET;
  const isAuthorized =
    authHeader === `Bearer ${cronSecret}` || querySecret === cronSecret;

  if (!isAuthorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  try {
    // Fetch LIVE matches (up to 50)
    const liveRes = await fetch(
      "https://sportscore.com/api/widget/matches/?sport=football&status=live&limit=50&src=bet9jatips",
      { cache: "no-store" }
    );

    // Fetch UPCOMING matches (up to 50)
    const upcomingRes = await fetch(
      "https://sportscore.com/api/widget/matches/?sport=football&status=scheduled&limit=50&src=bet9jatips",
      { cache: "no-store" }
    );

    const liveJson = liveRes.ok ? await liveRes.json() : { matches: [] };
    const upcomingJson = upcomingRes.ok ? await upcomingRes.json() : { matches: [] };

    // Combine both feeds
    const rawMatches = [
      ...(liveJson.matches || []),
      ...(upcomingJson.matches || []),
    ];

    // Filter out finished matches and deduplicate by URL
    const uniqueMatchesMap = new Map();
    
    for (const match of rawMatches) {
      if (!match.url || isFinishedMatch(match)) continue;
      uniqueMatchesMap.set(match.url, match);
    }

    const filteredMatches = Array.from(uniqueMatchesMap.values());

    // Format for Supabase
    const formattedMatches = filteredMatches.map((match: any) => {
      const matchId = match.url.replace(/\//g, "-");
      const isLive = match.status === "live" || Boolean(match.live_minute);

      let minuteDisplay = "SOON";
      if (isLive) {
        minuteDisplay = match.live_minute ? `${match.live_minute}'` : "LIVE";
      } else if (match.time) {
        // For upcoming games, show kickoff time (e.g., "20:00")
        minuteDisplay = new Date(match.time).toLocaleTimeString("en-GB", {
          timeZone: "Africa/Lagos",
          hour: "2-digit",
          minute: "2-digit",
        });
      }

      const countryPrefix = match.country ? `${match.country}: ` : "";
      const leagueLabel =
        match.competition && !String(match.competition).startsWith(match.country)
          ? `${countryPrefix}${match.competition}`
          : match.competition || "Football";

      return {
        id: matchId,
        league: leagueLabel,
        country_logo: match.country_logo || null,
        home_team: match.home || "Home",
        away_team: match.away || "Away",
        home_logo: match.home_logo || null,
        away_logo: match.away_logo || null,
        home_score: Number(match.home_score) || 0,
        away_score: Number(match.away_score) || 0,
        minute: minuteDisplay,
        status: isLive ? "inplay" : "scheduled",
        updated_at: new Date().toISOString(),
      };
    });

    // Clear old data
    await supabase.from("live_scores").delete().neq("id", "none");

    // Insert fresh data
    if (formattedMatches.length > 0) {
      const { error } = await supabase
        .from("live_scores")
        .upsert(formattedMatches, { onConflict: "id" });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      liveCount: formattedMatches.filter((m) => m.status === "inplay").length,
      upcomingCount: formattedMatches.filter((m) => m.status === "scheduled").length,
      totalCount: formattedMatches.length,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

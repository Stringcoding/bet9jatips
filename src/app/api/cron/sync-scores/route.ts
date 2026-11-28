import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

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

  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Missing API_FOOTBALL_KEY" }, { status: 500 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  try {
    // ✅ FETCH LIVE MATCHES & UPCOMING MATCHES FROM API-FOOTBALL
    // We fetch live=all and next=20 to get a good mix of live and upcoming games
    const res = await fetch(
      "https://v3.football.api-sports.io/fixtures?live=all",
      {
        headers: {
          "x-apisports-key": apiKey,
        },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const errorText = await res.text();
      return NextResponse.json({ error: `API Error: ${errorText}` }, { status: 500 });
    }

    const json = await res.json();
    const rawMatches = json.response || [];

    // Map API-Football structure to your Supabase table
    const formattedMatches = rawMatches
      .filter((item: any) => item.fixture && item.teams && item.league)
      .map((item: any) => {
        
        // Unique ID: fixture ID
        const matchId = item.fixture.id.toString();
        
        // Status mapping: 1H, HT, 2H, ET, FT, etc.
        const statusShort = item.fixture.status.short;
        const elapsed = item.fixture.status.elapsed;
        
        let minuteDisplay = "LIVE";
        let isScheduled = false;

        if (statusShort === "NS") {
          // Not Started (Upcoming)
          isScheduled = true;
          const kickoff = new Date(item.fixture.date);
          minuteDisplay = kickoff.toLocaleTimeString("en-GB", {
            timeZone: "Africa/Lagos",
            hour: "2-digit",
            minute: "2-digit",
          });
        } else if (statusShort === "FT" || statusShort === "AET" || statusShort === "PEN") {
          minuteDisplay = "FT";
        } else if (statusShort === "HT") {
          minuteDisplay = "HT";
        } else if (elapsed) {
          minuteDisplay = `${elapsed}'`;
        } else if (statusShort === "1H" || statusShort === "2H") {
           minuteDisplay = "LIVE";
        }

        // Country prefix to avoid confusion (e.g. "England: Premier League")
        const countryPrefix = item.league.country ? `${item.league.country}: ` : "";
        const leagueLabel = `${countryPrefix}${item.league.name}`;

        return {
          id: matchId,
          league: leagueLabel,
          country_logo: item.league.flag || null, // API-Football provides flag URLs
          home_team: item.teams.home.name || "Home",
          away_team: item.teams.away.name || "Away",
          home_logo: item.teams.home.logo || null,
          away_logo: item.teams.away.logo || null,
          home_score: item.goals.home ?? 0,
          away_score: item.goals.away ?? 0,
          minute: minuteDisplay,
          status: isScheduled ? "scheduled" : (minuteDisplay === "FT" ? "finished" : "inplay"),
          updated_at: new Date().toISOString(),
        };
      });

    // 2. Clear old data
    await supabase.from("live_scores").delete().neq("id", "none");

    // 3. Insert fresh data
    if (formattedMatches.length > 0) {
      const { error } = await supabase
        .from("live_scores")
        .upsert(formattedMatches, { onConflict: "id" });

      if (error) {
        return NextResponse.json({ error: `Supabase Error: ${error.message}` }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      liveCount: formattedMatches.filter((m: any) => m.status === "inplay").length,
      upcomingCount: formattedMatches.filter((m: any) => m.status === "scheduled").length,
      totalCount: formattedMatches.length,
    });

  } catch (error: any) {
    console.error("Sync Error:", error.message);
    return NextResponse.json({ error: `System Error: ${error.message}` }, { status: 500 });
  }
}

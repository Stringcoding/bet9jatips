import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const querySecret = searchParams.get("secret");
  const authHeader = request.headers.get("authorization");

  const cronSecret = process.env.CRON_SECRET;
  const isAuthorized = authHeader === `Bearer ${cronSecret}` || querySecret === cronSecret;

  if (!isAuthorized) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!apiKey) return NextResponse.json({ error: "Missing API_FOOTBALL_KEY" }, { status: 500 });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  try {
    // 1. Fetch LIVE matches
    const liveRes = await fetch("https://v3.football.api-sports.io/fixtures?live=all", {
      headers: { "x-apisports-key": apiKey },
      cache: "no-store",
    });
    
    let rawMatches = [];
    if (liveRes.ok) {
      const liveJson = await liveRes.json();
      rawMatches = liveJson.response || [];
    }

    // 2. If NO live matches, fetch UPCOMING matches for today
    if (rawMatches.length === 0) {
      const today = new Date().toISOString().split("T")[0];
      const upcomingRes = await fetch(`https://v3.football.api-sports.io/fixtures?date=${today}`, {
        headers: { "x-apisports-key": apiKey },
        cache: "no-store",
      });
      if (upcomingRes.ok) {
        const upcomingJson = await upcomingRes.json();
        // Filter for games that haven't started yet (NS = Not Started)
        rawMatches = (upcomingJson.response || []).filter(
          (m: any) => m.fixture.status.short === "NS"
        ).slice(0, 10); // Limit to 10 upcoming games
      }
    }

    // 3. Map the data
    const formattedMatches = rawMatches.map((item: any) => {
      const statusShort = item.fixture.status.short;
      const elapsed = item.fixture.status.elapsed;
      
      let minuteDisplay = "SOON";
      if (statusShort === "HT") minuteDisplay = "HT";
      else if (elapsed) minuteDisplay = `${elapsed}'`;
      else if (statusShort === "1H" || statusShort === "2H") minuteDisplay = "LIVE";
      else if (statusShort === "NS") {
         minuteDisplay = new Date(item.fixture.date).toLocaleTimeString("en-GB", {
            timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit"
         });
      }

      const countryPrefix = item.league.country ? `${item.league.country}: ` : "";

      return {
        id: item.fixture.id.toString(),
        league: `${countryPrefix}${item.league.name}`,
        country_logo: item.league.flag || null,
        home_team: item.teams.home.name,
        away_team: item.teams.away.name,
        home_logo: item.teams.home.logo || null,
        away_logo: item.teams.away.logo || null,
        home_score: item.goals.home ?? 0,
        away_score: item.goals.away ?? 0,
        minute: minuteDisplay,
        status: statusShort === "NS" ? "scheduled" : "inplay",
        updated_at: new Date().toISOString(),
      };
    });

    await supabase.from("live_scores").delete().neq("id", "none");

    if (formattedMatches.length > 0) {
      await supabase.from("live_scores").upsert(formattedMatches, { onConflict: "id" });
    }

    return NextResponse.json({
      success: true,
      liveCount: formattedMatches.filter((m: any) => m.status === "inplay").length,
      upcomingCount: formattedMatches.filter((m: any) => m.status === "scheduled").length,
      totalCount: formattedMatches.length,
    });

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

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
    // ✅ SINGLE REQUEST: Fetch ALL currently live matches (up to 50 leagues)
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
      return NextResponse.json({ error: `API Error: ${res.statusText}` }, { status: 500 });
    }

    const json = await res.json();
    const rawMatches = json.response || [];

    // Map the API-Football response to your Supabase schema
    const formattedMatches = rawMatches
      .filter((item: any) => item.fixture && item.teams && item.league)
      .map((item: any) => {
        const matchId = item.fixture.id.toString();
        const statusShort = item.fixture.status.short;
        const elapsed = item.fixture.status.elapsed;

        let minuteDisplay = "LIVE";
        if (statusShort === "HT") {
          minuteDisplay = "HT";
        } else if (elapsed) {
          minuteDisplay = `${elapsed}'`;
        } else if (statusShort === "1H" || statusShort === "2H") {
          minuteDisplay = "LIVE";
        }

        const countryPrefix = item.league.country ? `${item.league.country}: ` : "";
        const leagueLabel = `${countryPrefix}${item.league.name}`;

        return {
          id: matchId,
          league: leagueLabel,
          country_logo: item.league.flag || null,
          home_team: item.teams.home.name || "Home",
          away_team: item.teams.away.name || "Away",
          home_logo: item.teams.home.logo || null,
          away_logo: item.teams.away.logo || null,
          home_score: item.goals.home ?? 0,
          away_score: item.goals.away ?? 0,
          minute: minuteDisplay,
          status: "inplay", // Since we only fetched live matches
          updated_at: new Date().toISOString(),
        };
      });

    // Clear old data so only current live matches show
    await supabase.from("live_scores").delete().neq("id", "none");

    // Insert fresh live data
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
      liveCount: formattedMatches.length,
    });

  } catch (error: any) {
    console.error("Sync Error:", error.message);
    return NextResponse.json({ error: `System Error: ${error.message}` }, { status: 500 });
  }
}

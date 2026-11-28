"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LiveScoresRefresher() {
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => {
    // Listen for any changes to the live_scores table
    const channel = supabase
      .channel("live-scores-page-refresh")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_scores" },
        () => {
          // Trigger a server-side re-render to fetch the fresh data
          router.refresh();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [router, supabase]);

  return null; // This component renders nothing visually
}

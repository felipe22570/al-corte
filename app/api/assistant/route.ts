import { createAssistantClient } from "@/lib/ai/agent";
import { readAiConfig, readAnthropicApiKey } from "@/lib/ai/config";
import { supabaseUsageStore } from "@/lib/ai/usage";
import { handleAssistantRequest } from "@/lib/assistant/route-handler";
import { todayInBogota } from "@/lib/domain/dates";
import { createSupabaseAssistantSource } from "@/lib/queries/assistant-account";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
/** Vercel Hobby allows up to 300 s with fluid compute (checked on 2026-12-05); a turn has at most 8 calls (D69). */
export const maxDuration = 300;

/** The assistant (H14): one turn per request, streamed as NDJSON. */
export async function POST(request: Request) {
  const apiKey = readAnthropicApiKey();
  return handleAssistantRequest(request, {
    async session() {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      return { userId: user.id, usage: supabaseUsageStore(supabase), source: createSupabaseAssistantSource(supabase, user.id) };
    },
    client: apiKey ? createAssistantClient(apiKey) : null,
    config: readAiConfig(),
    today: () => todayInBogota(),
  });
}

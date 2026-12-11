import { apiRoute } from "@/lib/query/route";
import { loadNavBadges } from "@/lib/shell-server";

// The desk menu's badges (what waits for this person).
export const GET = apiRoute(({ ctx }) => loadNavBadges(ctx));

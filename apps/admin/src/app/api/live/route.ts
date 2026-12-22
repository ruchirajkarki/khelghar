import { readLive } from "@/lib/live";
import { staffApi } from "@/lib/staff";

export async function GET() {
  return staffApi({ stats: ["view"], room: ["list"], report: ["list"] }, readLive);
}

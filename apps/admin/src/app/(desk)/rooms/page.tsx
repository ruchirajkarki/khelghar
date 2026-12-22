import { PageHead } from "@/components/bits";
import { requireStaff } from "@/lib/staff";
import { RoomsTable } from "./rooms-table";

export const metadata = { title: "Live rooms" };

export default async function RoomsPage() {
  await requireStaff({ room: ["list"] });
  return (
    <div>
      <PageHead title="Live rooms">
        Online tables open right now. The list updates by itself. Some games only share how many
        people are connected, not their names.
      </PageHead>
      <RoomsTable />
    </div>
  );
}

import { DepartmentPortalView } from "@/components/DepartmentPortalView";

export default function EMSPortalPage() {
  return (
    <DepartmentPortalView
      title="Ambulance & EMS Dispatch Portal"
      subtitle="Assigned medical calls, OSRM emergency routing, and on-scene status updates"
      allowedRoles={["AMBULANCE_EMS"]}
      categoryFilter={["Medical", "Road Accident", "Fire"]}
      poiFocus={["HOSPITALS", "EMERGENCY"]}
    />
  );
}

import { DepartmentPortalView } from "@/components/DepartmentPortalView";

export default function HospitalPortalPage() {
  return (
    <DepartmentPortalView
      title="Hospital Emergency & Trauma Portal"
      subtitle="Authorized emergency patient notifications, nearby trauma centers, and incident coordination"
      allowedRoles={["HOSPITAL"]}
      categoryFilter={["Medical", "Road Accident", "Fire", "Chemical Hazard"]}
      poiFocus={["HOSPITALS", "EMERGENCY"]}
    />
  );
}

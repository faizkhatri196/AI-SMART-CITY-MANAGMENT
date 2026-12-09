import { DepartmentPortalView } from "@/components/DepartmentPortalView";

export default function FirePortalPage() {
  return (
    <DepartmentPortalView
      title="Fire Department Operations Portal"
      subtitle="3D fire & smoke plume inspection, nearby hydrants & fire stations, and dispatch lifecycle"
      allowedRoles={["FIRE_DEPARTMENT"]}
      categoryFilter={["Fire", "Building Collapse", "Industrial Accident", "Chemical Hazard"]}
      poiFocus={["FIRE_STATIONS", "HYDRANTS"]}
      enableFire3D={true}
    />
  );
}

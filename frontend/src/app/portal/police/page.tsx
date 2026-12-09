import { DepartmentPortalView } from "@/components/DepartmentPortalView";

export default function PolicePortalPage() {
  return (
    <DepartmentPortalView
      title="Police & Public Safety Portal"
      subtitle="Patrol coordination, road accident & public safety incidents, and precinct routing"
      allowedRoles={["POLICE"]}
      categoryFilter={["Road Accident", "Public Safety", "Other"]}
      poiFocus={["POLICE"]}
    />
  );
}

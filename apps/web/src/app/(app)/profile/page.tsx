import { OrganizationViewGate } from "@/components/OrganizationViewGate";
import { ProtectedRoute } from "@/components/RouteGuards";
import { ProfilePage } from "@/components/profile/ProfilePage";

export default function ProfileRoute() {
  return (
    <ProtectedRoute>
      <OrganizationViewGate
        heading="Profile isn't available in a view-only session"
        description="Your own account settings are in the DubGrid portal."
      >
        <ProfilePage />
      </OrganizationViewGate>
    </ProtectedRoute>
  );
}

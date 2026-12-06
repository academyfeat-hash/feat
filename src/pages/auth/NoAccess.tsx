import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";

export default function NoAccess({ reason }: { reason: "no-role" | "inactive" }) {
  const { signOut, profile } = useAuth();
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="surface max-w-md space-y-4 p-8 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-warning" />
        <h1 className="font-display text-3xl font-bold uppercase text-primary">{reason === "inactive" ? "Account disabled" : "Awaiting access"}</h1>
        <p className="text-sm text-muted-foreground">{reason === "inactive" ? "Your account has been deactivated. Please contact the academy administrator."
          : `Hi ${profile?.full_name ?? ""}, your account has no role yet. Ask the academy administrator to assign one, then sign in again.`}</p>
        <Button onClick={signOut} variant="outline">Sign out</Button>
      </div>
    </div>
  );
}

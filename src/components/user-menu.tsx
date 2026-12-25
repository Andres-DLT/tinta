import { getCurrentUser } from "@/lib/auth";
import { ProfileMenuControls } from "./profile-dialog";

/** Lee la sesión: debe renderizarse dentro de un <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser();
  return <ProfileMenuControls name={user.name} email={user.email} color={user.color} />;
}

export function UserMenuSkeleton() {
  return (
    <div className="flex items-center gap-3">
      <div className="hidden h-8 w-32 animate-pulse rounded bg-surface-2 sm:block" />
      <div className="size-9 animate-pulse rounded-full bg-surface-2" />
    </div>
  );
}

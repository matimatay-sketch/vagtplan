import { Logo } from "@/components/brand/logo";
import { da } from "@/lib/i18n/da";

export default function WallNotFound() {
  return (
    <div className="grid min-h-dvh place-content-center gap-6 bg-sidebar p-10 text-center text-sidebar-foreground">
      <Logo className="justify-self-center text-white" />
      <p className="max-w-md text-xl">{da.wall.notFound}</p>
    </div>
  );
}

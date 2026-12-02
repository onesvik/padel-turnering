import { NavLink, Route, Routes, useLocation } from "react-router";
import { GroupEdit } from "./pages/GroupEdit";
import { NewTournament } from "./pages/NewTournament";
import { PlayerEdit } from "./pages/PlayerEdit";
import { PlayerProfile } from "./pages/PlayerProfile";
import { Players } from "./pages/Players";
import { Settings } from "./pages/Settings";
import { Help } from "./pages/Help";
import { Stats } from "./pages/Stats";
import { TournamentView } from "./pages/TournamentView";
import { TvView } from "./pages/TvView";
import { Tournaments } from "./pages/Tournaments";
import { Icon, type IconName } from "./ui/kit";
import { useClubGate } from "./data/sync";
import { ClubGate, SyncBadge, SyncNotice } from "./ui/sync";

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: "/", label: "Play", icon: "ball" },
  { to: "/players", label: "Players", icon: "users" },
  { to: "/stats", label: "Stats", icon: "chart" },
];

export function App() {
  const { pathname } = useLocation();
  const gate = useClubGate();
  const showTabs = tabs.some((t) => t.to === pathname);
  if (gate === "loading") return null;
  if (gate === "ask") return <ClubGate />;
  if (pathname.endsWith("/tv")) {
    return (
      <Routes>
        <Route path="/t/:id/tv" element={<TvView />} />
      </Routes>
    );
  }
  return (
    <div className="relative mx-auto min-h-dvh max-w-2xl px-4">
      <SyncBadge aboveTabs={showTabs} />
      <SyncNotice />
      <main className={showTabs ? "pb-28" : "pb-10"}>
        <Routes>
          <Route path="/" element={<Tournaments />} />
          <Route path="/new" element={<NewTournament />} />
          <Route path="/t/:id" element={<TournamentView />} />
          <Route path="/players" element={<Players />} />
          <Route path="/players/new" element={<PlayerEdit />} />
          <Route path="/players/:id" element={<PlayerProfile />} />
          <Route path="/players/:id/edit" element={<PlayerEdit />} />
          <Route path="/groups/new" element={<GroupEdit />} />
          <Route path="/groups/:id" element={<GroupEdit />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/help" element={<Help />} />
          <Route path="*" element={<Tournaments />} />
        </Routes>
      </main>
      {showTabs && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-page/85 backdrop-blur-lg pb-safe">
          <div className="mx-auto flex max-w-2xl">
            {tabs.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                end
                className={({ isActive }) =>
                  `flex flex-1 flex-col items-center gap-1 pt-2.5 pb-1 text-[11px] font-bold tracking-widest uppercase transition ${
                    isActive ? "text-accent" : "text-mute"
                  }`
                }
              >
                <Icon name={t.icon} className="size-6" />
                {t.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthModal } from "./components/AuthModal";
import { SPORTS_FALLBACK } from "./data/sports";
import { ensureAuthenticated, fetchSports } from "./lib/api";
import { AyarlarPage } from "./pages/AyarlarPage";
import { KameraPage } from "./pages/KameraPage";
import { LandingPage } from "./pages/LandingPage";
import { RaporPage } from "./pages/RaporPage";
import { SistemPage } from "./pages/SistemPage";
import type { SportConfig, UserProfile } from "./types";

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sports, setSports] = useState<SportConfig[]>(SPORTS_FALLBACK);
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    ensureAuthenticated()
      .then(({ user: u }) => setUser(u))
      .catch(() => {});

    fetchSports()
      .then((list) => {
        if (list.length > 0) setSports(list);
      })
      .catch(() => {});
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={<LandingPage user={user} onOpenAuth={() => setAuthOpen(true)} />}
        />
        <Route
          path="/sistem"
          element={<SistemPage user={user} sports={sports} onOpenAuth={() => setAuthOpen(true)} />}
        />
        <Route
          path="/kamera"
          element={<KameraPage user={user} sports={sports} onOpenAuth={() => setAuthOpen(true)} />}
        />
        <Route
          path="/rapor"
          element={<RaporPage user={user} sports={sports} onOpenAuth={() => setAuthOpen(true)} />}
        />
        <Route
          path="/ayarlar"
          element={
            <AyarlarPage
              user={user}
              onUserUpdated={(u) => setUser(u)}
              onOpenAuth={() => setAuthOpen(true)}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        currentUser={user}
        onAuthenticated={(u) => setUser(u)}
      />
    </BrowserRouter>
  );
}

export default App;

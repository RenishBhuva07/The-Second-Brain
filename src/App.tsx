import { lazy, Suspense, useEffect, useState, useTransition } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { SettingsProvider } from "@/context/SettingsContext";
import { AuthProvider } from "@/context/AuthContext";
import { CategoryProvider } from "@/context/CategoryContext";
import { NotesProvider } from "@/context/NotesContext";
import { UserDataProvider } from "@/context/UserDataContext";
import { RoadmapProvider } from "@/context/RoadmapContext";
import { FavoritesProvider } from "@/context/FavoritesContext";
import { RevisionProvider } from "@/context/RevisionContext";
import { SearchProvider } from "@/context/SearchContext";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { WorkspaceBootstrapper } from "@/components/layout/WorkspaceBootstrapper";
import { AuthGateScreen } from "@/components/auth/AuthGateScreen";
import { NeuralPulseLoader } from "@/components/ui/NeuralPulseLoader";

const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const AllNotesPage = lazy(() =>
  import("@/pages/AllNotesPage").then((m) => ({ default: m.AllNotesPage })),
);
const CategoriesPage = lazy(() =>
  import("@/pages/CategoriesPage").then((m) => ({ default: m.CategoriesPage })),
);
const NeuralGoalsPage = lazy(() =>
  import("@/pages/NeuralGoalsPage").then((m) => ({ default: m.NeuralGoalsPage })),
);
const NeuralGoalCreatePage = lazy(() =>
  import("@/pages/NeuralGoalCreatePage").then((m) => ({ default: m.NeuralGoalCreatePage })),
);
const NeuralGoalDetailPage = lazy(() =>
  import("@/pages/NeuralGoalDetailPage").then((m) => ({ default: m.NeuralGoalDetailPage })),
);
const NeuralGoalEditPage = lazy(() =>
  import("@/pages/NeuralGoalEditPage").then((m) => ({ default: m.NeuralGoalEditPage })),
);
const CategoryDetailPage = lazy(() =>
  import("@/pages/CategoryDetailPage").then((m) => ({
    default: m.CategoryDetailPage,
  })),
);
const TopicPage = lazy(() =>
  import("@/pages/TopicPage").then((m) => ({ default: m.TopicPage })),
);
const BookmarksPage = lazy(() =>
  import("@/pages/BookmarksPage").then((m) => ({ default: m.BookmarksPage })),
);
const FavoritesPage = lazy(() =>
  import("@/pages/FavoritesPage").then((m) => ({ default: m.FavoritesPage })),
);
const RecentPage = lazy(() =>
  import("@/pages/RecentPage").then((m) => ({ default: m.RecentPage })),
);
const SettingsPage = lazy(() =>
  import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const NotFoundPage = lazy(() =>
  import("@/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);

function PageFallback() {
  return <NeuralPulseLoader variant="overlay" label="Loading page" />;
}

function TransitionRoutes() {
  const location = useLocation();
  const [displayLocation, setDisplayLocation] = useState(location);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (
      location.key === displayLocation.key &&
      location.pathname === displayLocation.pathname &&
      location.search === displayLocation.search &&
      location.hash === displayLocation.hash
    ) {
      return;
    }

    // Never defer authentication/unlock transitions
    if (location.pathname === "/unlock" || displayLocation.pathname === "/unlock") {
      setDisplayLocation(location);
      return;
    }

    startTransition(() => {
      setDisplayLocation(location);
    });
  }, [location, displayLocation]);

  return (
    <>
      <Routes location={displayLocation}>
        <Route path="/unlock" element={<AuthGateScreen />} />
        <Route
          element={
            <ProtectedRoute>
              <WorkspaceBootstrapper>
                <AppLayout />
              </WorkspaceBootstrapper>
            </ProtectedRoute>
          }
        >
          <Route
            path="/"
            element={
              <Suspense fallback={<PageFallback />}>
                <DashboardPage />
              </Suspense>
            }
          />
          <Route
            path="/notes"
            element={
              <Suspense fallback={<PageFallback />}>
                <AllNotesPage />
              </Suspense>
            }
          />
          <Route
            path="/notes/:slug"
            element={
              <Suspense fallback={<PageFallback />}>
                <TopicPage />
              </Suspense>
            }
          />
          <Route
            path="/categories"
            element={
              <Suspense fallback={<PageFallback />}>
                <CategoriesPage />
              </Suspense>
            }
          />
          <Route
            path="/categories/:slug"
            element={
              <Suspense fallback={<PageFallback />}>
                <CategoryDetailPage />
              </Suspense>
            }
          />
          <Route
            path="/neural-goals"
            element={
              <Suspense fallback={<PageFallback />}>
                <NeuralGoalsPage />
              </Suspense>
            }
          />
          <Route
            path="/neural-goals/new"
            element={
              <Suspense fallback={<PageFallback />}>
                <NeuralGoalCreatePage />
              </Suspense>
            }
          />
          <Route
            path="/neural-goals/:id"
            element={
              <Suspense fallback={<PageFallback />}>
                <NeuralGoalDetailPage />
              </Suspense>
            }
          />
          <Route
            path="/neural-goals/:id/edit"
            element={
              <Suspense fallback={<PageFallback />}>
                <NeuralGoalEditPage />
              </Suspense>
            }
          />
          <Route
            path="/bookmarks"
            element={
              <Suspense fallback={<PageFallback />}>
                <BookmarksPage />
              </Suspense>
            }
          />
          <Route
            path="/favorites"
            element={
              <Suspense fallback={<PageFallback />}>
                <FavoritesPage />
              </Suspense>
            }
          />
          <Route
            path="/recent"
            element={
              <Suspense fallback={<PageFallback />}>
                <RecentPage />
              </Suspense>
            }
          />
          <Route
            path="/settings"
            element={
              <Suspense fallback={<PageFallback />}>
                <SettingsPage />
              </Suspense>
            }
          />
        </Route>
        <Route
          path="/404"
          element={
            <Suspense fallback={<PageFallback />}>
              <NotFoundPage />
            </Suspense>
          }
        />
        <Route
          path="*"
          element={
            <Suspense fallback={<PageFallback />}>
              <NotFoundPage />
            </Suspense>
          }
        />
      </Routes>
      {isPending && displayLocation.pathname !== "/unlock" && (
        <NeuralPulseLoader variant="overlay" label="Loading page" />
      )}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <CategoryProvider>
          <NotesProvider>
          <UserDataProvider>
            <RoadmapProvider>
              <FavoritesProvider>
                <RevisionProvider>
                <BrowserRouter>
                  <SearchProvider>
                    <TransitionRoutes />
                  </SearchProvider>
                </BrowserRouter>
              </RevisionProvider>
            </FavoritesProvider>
            </RoadmapProvider>
          </UserDataProvider>
        </NotesProvider>
        </CategoryProvider>
      </SettingsProvider>
    </AuthProvider>
  );
}

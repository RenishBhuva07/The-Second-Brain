import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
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
import { NeuralCelebrationProvider } from "@/components/celebrations/NeuralCelebrationProvider";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { WorkspaceBootstrapper } from "@/components/layout/WorkspaceBootstrapper";
import { AuthGateScreen } from "@/components/auth/AuthGateScreen";
import { NeuralPulseLoader } from "@/components/ui/NeuralPulseLoader";
import {
  AllNotesRouteFallback,
  BookmarksRouteFallback,
  CategoriesRouteFallback,
  DashboardRouteFallback,
  FavoritesRouteFallback,
  NeuralGoalsRouteFallback,
  NeuralInterviewRouteFallback,
  RecentRouteFallback,
  SettingsRouteFallback,
} from "@/components/skeletons/RouteFallbacks";
import { CategoryDetailSkeleton } from "@/components/skeletons/CategoryDetailSkeleton";
import { NoteDetailSkeleton } from "@/components/skeletons/NoteDetailSkeleton";
import { NeuralGoalDetailSkeleton } from "@/components/skeletons/NeuralGoalDetailSkeleton";
import { NeuralGoalFormSkeleton } from "@/components/skeletons/NeuralGoalFormSkeleton";

const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const NeuralChroniclePage = lazy(() =>
  import("@/pages/NeuralChroniclePage").then((m) => ({ default: m.NeuralChroniclePage })),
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
const NeuralInterviewPage = lazy(() =>
  import("@/pages/NeuralInterviewPage").then((m) => ({ default: m.NeuralInterviewPage })),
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
  return (
    <Routes>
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
            <Suspense fallback={<DashboardRouteFallback />}>
              <DashboardPage />
            </Suspense>
          }
        />
        <Route
          path="/chronicle"
          element={
            <Suspense fallback={<PageFallback />}>
              <NeuralChroniclePage />
            </Suspense>
          }
        />
        <Route
          path="/notes"
          element={
            <Suspense fallback={<AllNotesRouteFallback />}>
              <AllNotesPage />
            </Suspense>
          }
        />
        <Route
          path="/notes/:slug"
          element={
            <Suspense fallback={<NoteDetailSkeleton />}>
              <TopicPage />
            </Suspense>
          }
        />
        <Route
          path="/categories"
          element={
            <Suspense fallback={<CategoriesRouteFallback />}>
              <CategoriesPage />
            </Suspense>
          }
        />
        <Route
          path="/categories/:slug"
          element={
            <Suspense fallback={<CategoryDetailSkeleton />}>
              <CategoryDetailPage />
            </Suspense>
          }
        />
        <Route
          path="/neural-goals"
          element={
            <Suspense fallback={<NeuralGoalsRouteFallback />}>
              <NeuralGoalsPage />
            </Suspense>
          }
        />
        <Route
          path="/neural-interview"
          element={
            <Suspense fallback={<NeuralInterviewRouteFallback />}>
              <NeuralInterviewPage />
            </Suspense>
          }
        />
        <Route
          path="/neural-goals/new"
          element={
            <Suspense fallback={<NeuralGoalFormSkeleton label="Loading new goal form" />}>
              <NeuralGoalCreatePage />
            </Suspense>
          }
        />
        <Route
          path="/neural-goals/:id"
          element={
            <Suspense fallback={<NeuralGoalDetailSkeleton />}>
              <NeuralGoalDetailPage />
            </Suspense>
          }
        />
        <Route
          path="/neural-goals/:id/edit"
          element={
            <Suspense fallback={<NeuralGoalFormSkeleton label="Loading goal editor" />}>
              <NeuralGoalEditPage />
            </Suspense>
          }
        />
        <Route
          path="/bookmarks"
          element={
            <Suspense fallback={<BookmarksRouteFallback />}>
              <BookmarksPage />
            </Suspense>
          }
        />
        <Route
          path="/favorites"
          element={
            <Suspense fallback={<FavoritesRouteFallback />}>
              <FavoritesPage />
            </Suspense>
          }
        />
        <Route
          path="/recent"
          element={
            <Suspense fallback={<RecentRouteFallback />}>
              <RecentPage />
            </Suspense>
          }
        />
        <Route
          path="/settings"
          element={
            <Suspense fallback={<SettingsRouteFallback />}>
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
                  <NeuralCelebrationProvider>
                    <SearchProvider>
                      <TransitionRoutes />
                    </SearchProvider>
                  </NeuralCelebrationProvider>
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

import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { SettingsProvider } from '@/context/SettingsContext';
import { UserDataProvider } from '@/context/UserDataContext';
import { RevisionProvider } from '@/context/RevisionContext';
import { SearchProvider } from '@/context/SearchContext';
import { DashboardPage } from '@/pages/DashboardPage';
import { AllNotesPage } from '@/pages/AllNotesPage';
import { CategoriesPage } from '@/pages/CategoriesPage';
import { CategoryDetailPage } from '@/pages/CategoryDetailPage';
import { TopicPage } from '@/pages/TopicPage';
import { BookmarksPage } from '@/pages/BookmarksPage';
import { RecentPage } from '@/pages/RecentPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';

export default function App() {
  return (
    <SettingsProvider>
      <UserDataProvider>
        <RevisionProvider>
          <BrowserRouter>
            <SearchProvider>
              <Routes>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/notes" element={<AllNotesPage />} />
                  <Route path="/notes/:slug" element={<TopicPage />} />
                  <Route path="/categories" element={<CategoriesPage />} />
                  <Route path="/categories/:slug" element={<CategoryDetailPage />} />
                  <Route path="/bookmarks" element={<BookmarksPage />} />
                  <Route path="/recent" element={<RecentPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/404" element={<NotFoundPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </SearchProvider>
          </BrowserRouter>
        </RevisionProvider>
      </UserDataProvider>
    </SettingsProvider>
  );
}

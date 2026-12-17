import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Breadcrumbs, PageHeader } from '@/components/ui/PageHeader';
import { NeuralGoalForm } from '@/components/neuralGoals/NeuralGoalForm';
import { useCategories } from '@/context/CategoryContext';

export function NeuralGoalCreatePage() {
  const navigate = useNavigate();
  const { records, createGoal } = useCategories();

  useEffect(() => {
    document.title = 'New Neural Goal · The Second Brain';
  }, []);

  return (
    <div className="mx-auto max-w-4xl pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]">
      <Breadcrumbs
        items={[
          { label: 'Neural Goals', to: '/neural-goals' },
          { label: 'New Goal' },
        ]}
      />

      <PageHeader
        eyebrow="Future Learning Pipeline"
        title="New Neural Goal"
        description="Define a subject to learn next, assign its visual identity, and collect your starting references."
      />

      <NeuralGoalForm
        existingRecords={records}
        onCreate={createGoal}
        onSuccess={() => navigate('/neural-goals')}
        onCancel={() => navigate('/neural-goals')}
      />
    </div>
  );
}

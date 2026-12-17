import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { Breadcrumbs, EmptyState, PageHeader } from '@/components/ui/PageHeader';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NeuralGoalForm } from '@/components/neuralGoals/NeuralGoalForm';
import { useCategories } from '@/context/CategoryContext';

export function NeuralGoalEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { records, isLoading, getCategoryRecordById, updateCategory } = useCategories();

  const goal = id ? getCategoryRecordById(id) : undefined;

  useEffect(() => {
    document.title = goal
      ? `Edit ${goal.name} · Neural Goals · The Second Brain`
      : 'Edit Neural Goal · The Second Brain';
  }, [goal]);

  if (isLoading && !goal) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  if (!goal || goal.isBuiltin) {
    return (
      <div className="mx-auto max-w-4xl">
        <Breadcrumbs
          items={[
            { label: 'Neural Goals', to: '/neural-goals' },
            { label: 'Not Found' },
          ]}
        />
        <EmptyState
          icon={AlertTriangle}
          title={goal?.isBuiltin ? 'Built-in category cannot be edited here' : 'Neural Goal not found'}
          description={
            goal?.isBuiltin
              ? 'Core built-in categories preserve immutable identity fields. You can manage their Neural References from the category page.'
              : 'The requested Neural Goal does not exist or may have been deleted.'
          }
          action={
            <NeuralActionButton
              variant="neutral"
              presentation="full"
              onClick={() => navigate('/neural-goals')}
            >
              Back to Neural Goals
            </NeuralActionButton>
          }
        />
      </div>
    );
  }

  const returnTab =
    goal.status === 'active'
      ? 'activated'
      : goal.status === 'archived'
      ? 'archived'
      : 'planned';

  return (
    <div className="mx-auto max-w-4xl pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]">
      <Breadcrumbs
        items={[
          { label: 'Neural Goals', to: '/neural-goals' },
          { label: `Edit ${goal.name}` },
        ]}
      />

      <PageHeader
        eyebrow="Future Learning Pipeline"
        title={`Edit ${goal.name}`}
      />

      <NeuralGoalForm
        key={goal.id}
        existingRecords={records}
        editingGoal={goal}
        onUpdate={updateCategory}
        onSuccess={() => navigate(`/neural-goals?tab=${returnTab}`)}
        onCancel={() => navigate(`/neural-goals?tab=${returnTab}`)}
      />
    </div>
  );
}

import BugHuntApp from '@/components/BugHuntApp';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const initialServerNow = Date.now();
  return <BugHuntApp initialServerNow={initialServerNow} />;
}

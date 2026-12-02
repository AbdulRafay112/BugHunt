import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Admin Control Room | Bug Hunt',
};

export default function AdminPage() {
  notFound();
}

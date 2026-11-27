import PanelTutorApp from "@/components/PanelTutorApp";

interface HomePageProps {
  searchParams: Promise<{ authError?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const resolved = await searchParams;
  const authError = resolved?.authError || null;

  return <PanelTutorApp initialAuthError={authError} />;
}

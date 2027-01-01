import { NotFoundBoundary } from "@/components/RouteBoundary";

// Anything dynamic here makes every route dynamic: see global-not-found.tsx.
export default function NotFound() {
  return (
    <NotFoundBoundary
      title="Page not found"
      message="Check the address, or go back home."
      backHref="/"
      backLabel="Go home"
    />
  );
}

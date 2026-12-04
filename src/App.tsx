import { Component, lazy, Suspense, type ErrorInfo, type ReactElement, type ReactNode } from 'react';
import { ExperienceProvider } from './state/ExperienceProvider';
import { useExperience } from './state/useExperience';
import { Experience } from './experience/Experience';

/* The 2D path is lazily imported so its SVG scenery never sits on the 3D
 * critical path. On a device that needs it, this is the only chunk that
 * matters; on one that does not, it is never fetched. */
const Fallback2D = lazy(() => import('./fallback/Fallback2D'));

/**
 * Catches a render-time throw anywhere in the 3D tree and routes to the 2D
 * card. Not a courtesy: the whole point of the fallback is that nobody is left
 * unable to read the message, and a thrown error in a shader or a geometry
 * builder is just as disqualifying as missing WebGL.
 */
class ExperienceBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Deliberately not surfaced to the user. There is no error UI in this
    // product; every failure path ends in a complete story, not an apology.
    if (import.meta.env.DEV) {
      console.error('[experience] falling back to 2D:', error, info.componentStack);
    }
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <Suspense fallback={null}>
          <Fallback2D />
        </Suspense>
      );
    }
    return this.props.children;
  }
}

/** Chooses the renderer from the capability gate the provider already ran. */
function Router(): ReactElement {
  const { state, capability } = useExperience();

  if (!capability.webgl || state.status === 'FALLBACK') {
    return (
      <Suspense fallback={null}>
        <Fallback2D />
      </Suspense>
    );
  }

  return (
    <ExperienceBoundary>
      <Experience />
    </ExperienceBoundary>
  );
}

export default function App(): ReactElement {
  return (
    <ExperienceProvider>
      <Router />
    </ExperienceProvider>
  );
}

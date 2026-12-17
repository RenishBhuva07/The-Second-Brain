import { DsaVisual } from './DsaVisual';
import { ReactVisual } from './ReactVisual';
import { JavaScriptVisual } from './JavaScriptVisual';
import { ReactNativeVisual } from './ReactNativeVisual';
import { NodeJsVisual } from './NodeJsVisual';
import { SystemDesignVisual } from './SystemDesignVisual';
import { TypeScriptVisual } from './TypeScriptVisual';
import { WebDevVisual } from './WebDevVisual';
import { FallbackVisual } from './FallbackVisual';

interface CategoryVisualDispatcherProps {
  slug: string;
  accent: string;
}

export function CategoryVisualDispatcher({ slug, accent }: CategoryVisualDispatcherProps) {
  switch (slug) {
    case 'dsa':
      return <DsaVisual accent={accent} />;
    case 'react':
      return <ReactVisual accent={accent} />;
    case 'javascript':
      return <JavaScriptVisual accent={accent} />;
    case 'react-native':
      return <ReactNativeVisual accent={accent} />;
    case 'nodejs':
      return <NodeJsVisual accent={accent} />;
    case 'system-design':
      return <SystemDesignVisual accent={accent} />;
    case 'typescript':
      return <TypeScriptVisual accent={accent} />;
    case 'web-development':
      return <WebDevVisual accent={accent} />;
    default:
      return <FallbackVisual accent={accent} />;
  }
}

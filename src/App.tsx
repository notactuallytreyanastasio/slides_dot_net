import { useStore } from './store';
import { Toolbar } from './components/Toolbar';
import { SlideNavigator } from './components/SlideNavigator';
import { Editor } from './components/Editor';
import { Present } from './components/Present';

export default function App() {
  const mode = useStore((s) => s.mode);
  return (
    <div className="app">
      <Toolbar />
      <div className="body">
        <SlideNavigator />
        <Editor />
      </div>
      {mode === 'present' && <Present />}
    </div>
  );
}

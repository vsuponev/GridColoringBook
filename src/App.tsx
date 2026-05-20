import { Route, Routes } from 'react-router-dom';
import { Editor } from './routes/Editor';
import { Gallery } from './routes/Gallery';
import { Print } from './routes/Print';

export function App() {
  return (
    <div className="app-shell">
      <Routes>
        <Route path="/" element={<Gallery />} />
        <Route path="/d/:id" element={<Editor />} />
        <Route path="/d/:id/print" element={<Print />} />
        <Route path="*" element={<Gallery />} />
      </Routes>
    </div>
  );
}

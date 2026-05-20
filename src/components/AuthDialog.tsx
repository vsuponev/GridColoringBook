import { useState } from 'react';
import { Dialog } from './Dialog';

type Props = {
  onSubmit: (password: string) => void;
  onClose: () => void;
};

export function AuthDialog({ onSubmit, onClose }: Props) {
  const [pw, setPw] = useState('');
  return (
    <Dialog title="Family password" onClose={onClose}>
      <p className="dialog-lede">
        This Grid Coloring Book is protected. Enter the password to continue.
      </p>
      <div className="dialog-body">
        <div className="field">
          <label htmlFor="auth-pw">Password</label>
          <input
            id="auth-pw"
            type="password"
            value={pw}
            onChange={e => setPw(e.target.value)}
            autoFocus
            onKeyDown={e => { if (e.key === 'Enter' && pw) onSubmit(pw); }}
          />
        </div>
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn btn-primary" disabled={!pw} onClick={() => onSubmit(pw)}>
          Continue
        </button>
      </div>
    </Dialog>
  );
}

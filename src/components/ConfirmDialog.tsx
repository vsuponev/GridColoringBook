import { Dialog } from './Dialog';

type Props = {
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string | null;
  danger?: boolean;
  onConfirm?: () => void;
  onClose: () => void;
};

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'OK',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onClose,
}: Props) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="dialog-lede">{message}</p>
      <div className="dialog-actions">
        {cancelLabel !== null && (
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {cancelLabel}
          </button>
        )}
        <button
          type="button"
          className={danger ? 'btn btn-primary danger' : 'btn btn-primary'}
          autoFocus
          onClick={() => {
            onConfirm?.();
            onClose();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

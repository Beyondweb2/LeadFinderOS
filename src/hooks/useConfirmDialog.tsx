import { useCallback, useRef, useState, type ReactNode } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

/* The app's own in-page confirm, in place of window.confirm (a native box blocks automation and looks foreign).
   const { confirm, dialog } = useConfirmDialog();  if (!(await confirm({ title, description }))) return;  … render {dialog} once. */
export interface ConfirmOptions { title: string; description?: string; confirmLabel?: string; testId?: string }
export function useConfirmDialog(): { confirm: (o: ConfirmOptions) => Promise<boolean>; dialog: ReactNode } {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const settle = useCallback((v: boolean) => { resolver.current?.(v); resolver.current = null; setOpts(null); }, []);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => { resolver.current?.(false); resolver.current = resolve; setOpts(o); }), []);
  const dialog = (
    <AlertDialog open={!!opts} onOpenChange={(open) => { if (!open) settle(false); }}>
      <AlertDialogContent data-testid={opts?.testId ?? 'confirm-dialog'}>
        <AlertDialogHeader>
          <AlertDialogTitle>{opts?.title}</AlertDialogTitle>
          {opts?.description ? <AlertDialogDescription className="whitespace-pre-line">{opts.description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel autoFocus>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => settle(true)} data-testid="confirm-dialog-ok">{opts?.confirmLabel ?? 'Continue'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { confirm, dialog };
}

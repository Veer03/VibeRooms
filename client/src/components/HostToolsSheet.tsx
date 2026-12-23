import type { BannedUser, Report, RoomSettings } from '@viberooms/shared';
import Dialog from './ui/Dialog';
import HoldToDeleteButton from './ui/HoldToDeleteButton';
import SettingsPanel from './SettingsPanel';
import ReportInbox from './ReportInbox';
import BanList from './BanList';

type Props = {
  open: boolean;
  onClose: () => void;
  isHost: boolean;
  isPrivate: boolean;
  settings: RoomSettings;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onMuteAll?: () => void;
  hasActiveVoice?: boolean;
  reports: Report[];
  onDismissReport: (reportId: string) => void;
  bans: BannedUser[];
  onUnban: (userId: string) => void;
  onDeleteRoom: () => void;
};

export default function HostToolsSheet({
  open,
  onClose,
  isHost,
  isPrivate,
  settings,
  onUpdateSettings,
  onMuteAll,
  hasActiveVoice,
  reports,
  onDismissReport,
  bans,
  onUnban,
  onDeleteRoom,
}: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Host tools"
      subtitle={
        isHost
          ? 'Tune how the room behaves, review reports, and manage bans.'
          : 'Review and clear reports sent by people in the room.'
      }
      wide
    >
      <div className="space-y-4">
        {isHost && (
          <SettingsPanel
            settings={settings}
            onUpdate={onUpdateSettings}
            isPrivate={isPrivate}
            onMuteAll={onMuteAll}
            hasActiveVoice={hasActiveVoice}
          />
        )}
        <ReportInbox reports={reports} onDismiss={onDismissReport} />
        {isHost && <BanList bans={bans} onUnban={onUnban} />}
        {isHost && (
          <section className="rounded-2xl border border-danger/30 bg-danger-soft/40 p-4">
            <h2 className="vr-panel-title text-danger">Danger zone</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Deleting closes the room for everyone right away. This can&apos;t be undone.
            </p>
            <div className="mt-3.5">
              <HoldToDeleteButton onConfirm={onDeleteRoom} />
            </div>
          </section>
        )}
      </div>
    </Dialog>
  );
}

import type { BannedUser, Report, RoomSettings } from '@viberooms/shared';
import Dialog from './ui/Dialog';
import SettingsPanel from './SettingsPanel';
import ReportInbox from './ReportInbox';
import BanList from './BanList';

type Props = {
  open: boolean;
  onClose: () => void;
  isHost: boolean;
  settings: RoomSettings;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  reports: Report[];
  onDismissReport: (reportId: string) => void;
  bans: BannedUser[];
  onUnban: (userId: string) => void;
};

export default function HostToolsSheet({
  open,
  onClose,
  isHost,
  settings,
  onUpdateSettings,
  reports,
  onDismissReport,
  bans,
  onUnban,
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
        {isHost && <SettingsPanel settings={settings} onUpdate={onUpdateSettings} />}
        <ReportInbox reports={reports} onDismiss={onDismissReport} />
        {isHost && <BanList bans={bans} onUnban={onUnban} />}
      </div>
    </Dialog>
  );
}

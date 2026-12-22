import { roomViewSchema } from '@auction/shared';
import { useNavigate } from 'react-router';
import { api } from '../api.ts';
import { RoomSettingsForm } from '../components/RoomSettingsForm.tsx';
import { PageTitle } from '../components/ui.tsx';

export function CreateRoomPage() {
  const navigate = useNavigate();
  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle tab="Create a room">Create a room</PageTitle>
      <div className="panel p-5 sm:p-6">
        <RoomSettingsForm
          submitLabel="Create room"
          busyLabel="Creating…"
          onSubmit={async (settings) => {
            const room = await api('/rooms', roomViewSchema, { method: 'POST', body: settings });
            await navigate(`/rooms/${room.id}`);
          }}
        />
      </div>
    </div>
  );
}

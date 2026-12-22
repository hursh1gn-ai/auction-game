import { announcementInputSchema, announcementSchema } from '@auction/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, post } from '../../api.ts';
import { controlClass, Form, TextArea } from '../../components/Form.tsx';
import {
  formatTime,
  messageFor,
  Notice,
  PageTitle,
  secondaryButton,
} from '../../components/ui.tsx';

export function AnnouncementPage() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['announcement'] });
  const current = useQuery({
    queryKey: ['announcement'],
    queryFn: ({ signal }) => api('/announcement', announcementSchema, { signal }),
  });
  const end = useMutation({
    mutationFn: (id: string) => post(`/admin/announcements/${id}/end`),
    onSettled: refresh,
  });
  const shown = current.data?.announcement;
  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle tab="Announcement">Announcement</PageTitle>
      <p className="text-muted">
        One message at the top of every page, for signed-in players. A new one replaces it.
      </p>
      {shown && (
        <section className="panel space-y-3 p-5" aria-label="Showing now">
          <p className="break-words">{shown.text}</p>
          <p className="text-sm text-muted">Shows until {formatTime(shown.endsAt)}</p>
          <button
            type="button"
            className={secondaryButton}
            disabled={end.isPending}
            onClick={() => end.mutate(shown.id)}
          >
            Stop showing it
          </button>
          {end.isError && <Notice kind="bad">{messageFor(end.error)}</Notice>}
        </section>
      )}
      <section className="panel p-5 sm:p-6">
        <Form
          schema={announcementInputSchema}
          read={(data) => ({ text: data.get('text'), hours: Number(data.get('hours')) })}
          submitLabel="Show to everyone"
          busyLabel="Publishing…"
          success="Published. Players see it within a minute."
          onSubmit={async (values) => {
            await post('/admin/announcements', values);
            await refresh();
          }}
        >
          {(errors) => (
            <>
              <TextArea name="text" label="Message" maxLength={200} error={errors['text']} />
              <div className="space-y-1.5">
                <label htmlFor="field-hours" className="block font-semibold">
                  Show it for
                </label>
                <select id="field-hours" name="hours" defaultValue="24" className={controlClass}>
                  <option value="1">1 hour</option>
                  <option value="24">1 day</option>
                  <option value="168">7 days</option>
                </select>
              </div>
            </>
          )}
        </Form>
      </section>
    </div>
  );
}

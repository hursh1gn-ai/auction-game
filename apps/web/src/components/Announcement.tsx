import { announcementSchema } from '@auction/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.ts';

export function Announcement() {
  const { data } = useQuery({
    queryKey: ['announcement'],
    queryFn: ({ signal }) => api('/announcement', announcementSchema, { signal }),
    refetchInterval: 60_000,
  });
  return (
    <div role="status">
      {data?.announcement && (
        <p className="border-b border-gold bg-raised px-4 py-2.5 text-center font-medium break-words">
          {data.announcement.text}
        </p>
      )}
    </div>
  );
}

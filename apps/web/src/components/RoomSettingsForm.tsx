import {
  auctionConfigSchema,
  categoriesSchema,
  type RoomSettings,
  roomSettingsSchema,
} from '@auction/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.ts';
import { controlClass, Field, Form } from './Form.tsx';

const defaults: RoomSettings = {
  name: '',
  visibility: 'PRIVATE',
  config: auctionConfigSchema.parse({}),
};

/** An empty box becomes NaN, which the schema refuses with its usual message. */
const number = (data: FormData, name: string) => {
  const text = String(data.get(name) ?? '').trim();
  return text === '' ? Number.NaN : Number(text);
};

function read(data: FormData) {
  const config = (name: string) => number(data, `config.${name}`);
  const antiSniping = (name: string) => number(data, `config.antiSniping.${name}`);
  return {
    name: data.get('name'),
    visibility: data.get('visibility'),
    config: {
      categorySlug: data.get('config.categorySlug') || null,
      itemCount: config('itemCount'),
      minParticipants: config('minParticipants'),
      maxParticipants: config('maxParticipants'),
      startingBudget: config('startingBudget'),
      minimumStartingPrice: config('minimumStartingPrice'),
      defaultBidIncrement: config('defaultBidIncrement'),
      timerSeconds: config('timerSeconds'),
      allowSpectators: data.get('config.allowSpectators') === 'on',
      allowChat: data.get('config.allowChat') === 'on',
      antiSniping: {
        enabled: data.get('config.antiSniping.enabled') === 'on',
        triggerWindowSeconds: antiSniping('triggerWindowSeconds'),
        extensionSeconds: antiSniping('extensionSeconds'),
        maxTotalExtensionSeconds: antiSniping('maxTotalExtensionSeconds'),
      },
    },
  };
}

interface RoomSettingsFormProps {
  initial?: RoomSettings;
  submitLabel: string;
  busyLabel: string;
  onSubmit: (settings: RoomSettings) => Promise<void>;
}

export function RoomSettingsForm({ initial = defaults, ...form }: RoomSettingsFormProps) {
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => api('/catalogue/categories', categoriesSchema, { signal }),
  });
  const { config } = initial;
  return (
    <Form schema={roomSettingsSchema} read={read} {...form}>
      {(errors) => {
        const numberField = (name: string, label: string, value: number, hint?: string) => (
          <Field
            name={`config.${name}`}
            label={label}
            hint={hint}
            defaultValue={value}
            inputMode="numeric"
            autoComplete="off"
            error={errors[`config.${name}`]}
          />
        );
        const { antiSniping } = config;
        return (
          <>
            <Field
              name="name"
              label="Room name"
              defaultValue={initial.name}
              maxLength={40}
              autoComplete="off"
              error={errors['name']}
            />
            <fieldset className="space-y-2">
              <legend className="font-semibold">Who can join</legend>
              {(
                [
                  ['PRIVATE', 'Private', 'Only people with the room code'],
                  ['PUBLIC', 'Public', 'Anyone, from the list of live rooms'],
                ] as const
              ).map(([value, label, description]) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="radio"
                    name="visibility"
                    value={value}
                    defaultChecked={initial.visibility === value}
                    className="size-5 shrink-0 accent-accent"
                  />
                  <span>
                    <span className="font-medium">{label}</span>{' '}
                    <span className="block text-sm text-muted">{description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="field-category" className="block font-semibold">
                  Items from
                </label>
                <select
                  // Shows the saved choice once the list has loaded.
                  key={categories.data ? 'loaded' : 'loading'}
                  id="field-category"
                  name="config.categorySlug"
                  defaultValue={config.categorySlug ?? ''}
                  className={controlClass}
                >
                  <option value="">All categories</option>
                  {!categories.data && config.categorySlug && (
                    <option value={config.categorySlug}>{config.categorySlug}</option>
                  )}
                  {categories.data?.categories.map(({ slug, name, itemCount }) => (
                    <option key={slug} value={slug}>
                      {name} ({itemCount})
                    </option>
                  ))}
                </select>
              </div>
              {numberField('itemCount', 'Number of items', config.itemCount)}
              {numberField('startingBudget', 'Budget for each player', config.startingBudget)}
              {numberField('timerSeconds', 'Seconds for each item', config.timerSeconds)}
              {numberField('minParticipants', 'Fewest players', config.minParticipants)}
              {numberField('maxParticipants', 'Most players', config.maxParticipants)}
            </div>
            <div>
              {(
                [
                  ['allowChat', 'Players can chat', config.allowChat],
                  ['allowSpectators', 'Others can watch once it starts', config.allowSpectators],
                ] as const
              ).map(([name, label, checked]) => (
                <label
                  key={name}
                  className="flex min-h-11 cursor-pointer items-center gap-3 font-medium"
                >
                  <input
                    type="checkbox"
                    name={`config.${name}`}
                    defaultChecked={checked}
                    className="size-5 shrink-0 accent-accent"
                  />
                  {label}
                </label>
              ))}
            </div>
            <details className="rounded-lg border border-line p-4">
              <summary className="min-h-6 cursor-pointer font-semibold">Bidding rules</summary>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                {numberField(
                  'defaultBidIncrement',
                  'Smallest raise',
                  config.defaultBidIncrement,
                  'Each bid must beat the last by this much.',
                )}
                {numberField(
                  'minimumStartingPrice',
                  'Lowest starting price',
                  config.minimumStartingPrice,
                  'Cheaper items start at this price instead.',
                )}
                <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium sm:col-span-2">
                  <input
                    type="checkbox"
                    name="config.antiSniping.enabled"
                    defaultChecked={antiSniping.enabled}
                    className="size-5 shrink-0 accent-accent"
                  />
                  Add time when someone bids at the last moment
                </label>
                {numberField(
                  'antiSniping.triggerWindowSeconds',
                  'Last moment, in seconds',
                  antiSniping.triggerWindowSeconds,
                )}
                {numberField(
                  'antiSniping.extensionSeconds',
                  'Seconds added',
                  antiSniping.extensionSeconds,
                )}
                {numberField(
                  'antiSniping.maxTotalExtensionSeconds',
                  'Most seconds added per item',
                  antiSniping.maxTotalExtensionSeconds,
                )}
              </div>
            </details>
          </>
        );
      }}
    </Form>
  );
}

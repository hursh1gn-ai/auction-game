import {
  catalogueStatuses,
  categoryInputSchema,
  itemInputSchema,
  type StaffItem,
  staffCategoriesSchema,
  staffItemSchema,
  staffItemsSchema,
} from '@auction/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { post } from '../../api.ts';
import { FieldsForm } from '../../components/FieldsForm.tsx';
import { controlClass, Field, Form, TextArea } from '../../components/Form.tsx';
import { Pager } from '../../components/Pager.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { formatNumber, PageTitle, primaryButton, textLink } from '../../components/ui.tsx';
import { pageFrom } from '../../pageFrom.ts';
import { useStaffQuery } from './useStaffQuery.ts';
import { Waiting } from './Waiting.tsx';

const statuses: Record<StaffItem['status'], string> = {
  DRAFT: 'Draft, only staff can see it',
  PUBLISHED: 'Published, can be auctioned',
  ARCHIVED: 'Archived, kept for old matches',
};
const shortStatus = (status: StaffItem['status']) => statuses[status].split(',')[0];

export function ItemsPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFrom(params);
  const search = params.get('search') ?? '';
  const path = `items?${new URLSearchParams({ search, page: String(page) })}`;
  const query = useStaffQuery(path, staffItemsSchema);
  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle tab="Items">Items</PageTitle>
        <Link to="/admin/items/new" className={primaryButton}>
          Add an item
        </Link>
      </div>
      <SearchBox
        label="Item name"
        value={search}
        onSearch={(text) => setParams({ search: text })}
      />
      {query.data ? (
        <>
          <p role="status" className="text-muted">
            {query.data.total === 1 ? '1 item' : `${query.data.total} items`}
          </p>
          <ul className="space-y-2">
            {query.data.rows.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/admin/items/${item.id}`}
                  className="panel flex flex-wrap justify-between gap-x-4 p-4 hover:border-accent-strong"
                >
                  <span className="min-w-0 break-words">
                    <strong>{item.name}</strong>{' '}
                    <span className="text-muted">{item.category.name}</span>
                  </span>
                  <span className="text-muted">
                    Size {formatNumber(item.startingPrice)},{' '}
                    {shortStatus(item.status)?.toLowerCase()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            label="Item pages"
            page={page}
            pageCount={query.data.pageCount}
            onChange={(next) => setParams({ search, page: String(next) })}
          />
        </>
      ) : (
        <Waiting query={query} />
      )}
    </div>
  );
}

export function ItemEditorPage() {
  const { id = '' } = useParams();
  return id === 'new' ? <ItemEditor /> : <ExistingItem key={id} id={id} />;
}

function ExistingItem({ id }: { id: string }) {
  const query = useStaffQuery(`items/${encodeURIComponent(id)}`, staffItemSchema);
  // An older cached copy must not fill the form.
  if (!query.data || query.isFetching) return <Waiting query={query} />;
  return <ItemEditor item={query.data} />;
}

function ItemEditor({ item }: { item?: StaffItem }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const categories = useStaffQuery('categories', staffCategoriesSchema);
  if (!categories.data) return <Waiting query={categories} />;
  return (
    <div className="max-w-2xl space-y-6">
      <Link to="/admin/items" className={`${textLink} inline-flex min-h-11 items-center`}>
        Back to the items
      </Link>
      <PageTitle tab={item?.name ?? 'New item'}>{item ? 'Edit item' : 'New item'}</PageTitle>
      <section className="panel p-5 sm:p-6">
        <Form
          schema={itemInputSchema}
          read={(data) => {
            const text = (name: string) => String(data.get(name) ?? '');
            const price = text('startingPrice').replaceAll(/[\s,]/g, '');
            return {
              name: text('name'),
              description: text('description'),
              categorySlug: text('categorySlug'),
              startingPrice: price === '' ? Number.NaN : Number(price),
              tags: text('tags')
                .split(',')
                .map((tag) => tag.trim())
                .filter(Boolean),
              status: text('status'),
            };
          }}
          submitLabel={item ? 'Save item' : 'Add item'}
          busyLabel="Saving…"
          onSubmit={async (values) => {
            await post(`/admin/items${item ? `/${item.id}` : ''}`, values);
            await queryClient.invalidateQueries({ queryKey: ['admin'] });
            await queryClient.invalidateQueries({ queryKey: ['categories'] });
            await navigate(`/admin/items?search=${encodeURIComponent(values.name)}`);
          }}
        >
          {(errors) => (
            <>
              <Field name="name" label="Name" defaultValue={item?.name} error={errors['name']} />
              <TextArea
                name="description"
                label="Description"
                defaultValue={item?.description}
                error={errors['description']}
              />
              <div className="space-y-1.5">
                <label htmlFor="field-categorySlug" className="block font-semibold">
                  Category
                </label>
                <select
                  key={categories.data.categories.length}
                  id="field-categorySlug"
                  name="categorySlug"
                  defaultValue={item?.category.slug ?? ''}
                  className={controlClass}
                >
                  <option value="">Choose a category</option>
                  {categories.data.categories.map(({ slug, name }) => (
                    <option key={slug} value={slug}>
                      {name}
                    </option>
                  ))}
                </select>
                {errors['categorySlug'] && (
                  <p className="text-sm font-medium text-bad">{errors['categorySlug']}</p>
                )}
              </div>
              <Field
                name="startingPrice"
                label="Company size"
                hint="From 2,000 for a small company to 10,000 for a giant. Players get a smaller percentage of a bigger company."
                inputMode="numeric"
                defaultValue={item?.startingPrice}
                error={errors['startingPrice']}
              />
              <Field
                name="tags"
                label="Tags"
                hint="Separate them with commas. At most 10."
                defaultValue={item?.tags.join(', ')}
                error={
                  errors['tags'] ?? Object.entries(errors).find(([k]) => k.startsWith('tags.'))?.[1]
                }
              />
              <div className="space-y-1.5">
                <label htmlFor="field-status" className="block font-semibold">
                  Status
                </label>
                <select
                  id="field-status"
                  name="status"
                  defaultValue={item?.status ?? 'DRAFT'}
                  className={controlClass}
                >
                  {catalogueStatuses.map((status) => (
                    <option key={status} value={status}>
                      {statuses[status]}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-sm text-muted">
                Running auctions keep their own copy, so changes only affect new ones. Pictures
                cannot be uploaded yet. Items without one show a placeholder.
              </p>
            </>
          )}
        </Form>
      </section>
      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-xl">Add a category</h2>
        <FieldsForm
          schema={categoryInputSchema}
          fields={[{ name: 'name', label: 'Category name', id: 'field-category-name' }]}
          submitLabel="Add category"
          busyLabel="Adding…"
          success="Added. It is in the list above."
          onSubmit={async (values) => {
            await post('/admin/categories', values);
            await categories.refetch();
          }}
        />
      </section>
    </div>
  );
}

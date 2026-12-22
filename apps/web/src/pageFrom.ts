import { pageQuerySchema } from '@auction/shared';

/** The page number in the address bar, or 1 if it makes no sense. */
export const pageFrom = (params: URLSearchParams) =>
  pageQuerySchema.safeParse({ page: params.get('page') ?? undefined }).data?.page ?? 1;

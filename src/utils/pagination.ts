export interface PaginationQuery {
  page: number;
  limit: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * Converts a "page number" into the actual row offset MySQL needs.
 * e.g. page 1 with limit 20 -> offset 0 (first 20 rows)
 *      page 2 with limit 20 -> offset 20 (rows 21-40)
 */
export function toOffset(pagination: PaginationQuery): number {
  return (pagination.page - 1) * pagination.limit;
}

/**
 * Builds the small "meta" object returned alongside list results, so the
 * caller knows how many total records exist and how many pages there are -
 * needed to render pagination controls on a frontend.
 */
export function buildMeta(pagination: PaginationQuery, total: number): PaginationMeta {
  return {
    page: pagination.page,
    limit: pagination.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
  };
}
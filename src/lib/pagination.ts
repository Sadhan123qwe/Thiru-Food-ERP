export interface Page<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PageInput {
  page?: number;
  pageSize?: number;
}

export function pageArgs(input: PageInput = {}) {
  const page = Math.max(1, Math.trunc(input.page || 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(input.pageSize || 20)));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

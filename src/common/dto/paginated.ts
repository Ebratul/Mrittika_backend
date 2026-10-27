interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export class Paginated<T> {
  constructor(
    readonly items: readonly T[],
    readonly total: number,
    readonly page: number,
    readonly pageSize: number,
  ) {}

  toResponse(): PaginatedResponse<T> {
    return {
      data: [...this.items],
      meta: {
        page: this.page,
        pageSize: this.pageSize,
        total: this.total,
        totalPages: Math.ceil(this.total / this.pageSize),
      },
    };
  }
}

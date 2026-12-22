"use client";
/** A sortable, filterable table; on phones each row becomes a list item instead. */
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Empty } from "./bits";
import { Input } from "./ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

export function DataTable<T>({
  data,
  columns,
  rowId,
  card,
  filterLabel,
  filterText,
  sort = [],
  empty,
  toolbar,
}: {
  data: T[];
  columns: ColumnDef<T>[];
  rowId: (row: T) => string;
  /** The row on a phone. */
  card: (row: T) => ReactNode;
  filterLabel: string;
  /** What the filter box searches. */
  filterText: (row: T) => string;
  sort?: SortingState;
  empty: ReactNode;
  toolbar?: ReactNode;
}) {
  const [sorting, setSorting] = useState<SortingState>(sort);
  const [filter, setFilter] = useState("");
  const table = useReactTable({
    data,
    columns,
    getRowId: rowId,
    state: { sorting, globalFilter: filter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setFilter,
    // One check per row, whatever the columns are.
    getColumnCanGlobalFilter: () => true,
    globalFilterFn: (row, _col, value) =>
      filterText(row.original).toLowerCase().includes(String(value).trim().toLowerCase()),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  const rows = table.getRowModel().rows;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={filterLabel}
          aria-label={filterLabel}
          className="max-w-xs"
        />
        {toolbar}
      </div>
      {rows.length === 0 ? (
        <Empty>{data.length === 0 ? empty : "Nothing matches."}</Empty>
      ) : (
        <>
          <ul className="mt-3 border-t md:hidden">
            {rows.map((r) => (
              <li key={r.id} className="border-b py-3">
                {card(r.original)}
              </li>
            ))}
          </ul>
          <div className="mt-3 hidden md:block">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((g) => (
                  <TableRow key={g.id} className="hover:bg-transparent">
                    {g.headers.map((h) => {
                      const dir = h.column.getIsSorted();
                      const label = flexRender(h.column.columnDef.header, h.getContext());
                      return (
                        <TableHead
                          key={h.id}
                          className="text-muted-foreground"
                          aria-sort={
                            dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined
                          }
                        >
                          {h.column.getCanSort() ? (
                            <button
                              type="button"
                              onClick={h.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:text-foreground"
                            >
                              {label}
                              {dir === "asc" && <ArrowUpIcon className="size-3.5" aria-hidden />}
                              {dir === "desc" && <ArrowDownIcon className="size-3.5" aria-hidden />}
                            </button>
                          ) : (
                            label
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    {r.getVisibleCells().map((c) => (
                      <TableCell key={c.id} className="whitespace-normal">
                        {flexRender(c.column.columnDef.cell, c.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

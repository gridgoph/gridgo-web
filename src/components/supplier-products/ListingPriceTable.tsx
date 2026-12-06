import { TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPhp } from "@/lib/format";
import {
  buildPriceGrid,
  formatCellPrice,
  rowHeaderText,
  unitDisplayName,
} from "@/lib/listing-price-table";
import { unitLine, type Listing } from "@/lib/listings";
import type { PriceFlag } from "@/lib/product-templates";
import { cn } from "@/lib/utils";

/**
 * Staff display of a listing built from an Add products price table
 * (gridgo-supplier#347, D1): rows down, columns across, every offered cell with
 * its shop price and unit, empty cells as "Not offered". Wide tables scroll
 * horizontally inside the card with a sticky row-label column on narrow screens.
 */
export function ListingPriceTable({
  listing,
  flags = [],
}: {
  listing: Listing;
  /** Optional unusual-price flags from the review price check, matched by optionKey. */
  flags?: readonly PriceFlag[];
}) {
  const grid = buildPriceGrid(listing, flags);
  if (!grid) return null;

  return (
    <Card
      size="sm"
      className="min-w-0 w-full gap-0 border border-outline bg-card py-0 ring-0"
      data-testid="listing-price-table"
    >
      <CardHeader className="gap-1.5 border-b border-outline px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-body text-text-primary">Shop prices</CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary">{unitDisplayName(listing)}</Badge>
            <Badge variant="outline">
              {grid.pricedCount} of {grid.totalCells} offered
            </Badge>
          </div>
        </div>
        <CardDescription className="text-caption text-text-muted">
          Shop&apos;s price per unit; clients pay this plus GRIDGO&apos;s fee.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4 px-0 py-0">
        {grid.sections.map((section, sectionIndex) => {
          const captionParts = [
            listing.name ? `${listing.name} shop prices` : "Shop prices",
            section.extraLabel
              ? `${grid.extraAxisLabel ? `${grid.extraAxisLabel} ` : ""}${section.extraLabel}`
              : null,
            unitLine(listing),
          ].filter(Boolean);
          return (
            <div
              key={section.extraKey ?? "default"}
              className={cn(
                "min-w-0",
                sectionIndex > 0 && "border-t border-outline pt-3",
              )}
            >
              {section.extraLabel ? (
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2">
                  <p
                    className="text-caption text-text-secondary m-0"
                    style={{ fontFamily: "var(--font-medium)" }}
                  >
                    {grid.extraAxisLabel ? `${grid.extraAxisLabel}: ` : ""}
                    {section.extraLabel}
                    {section.extraHint ? ` (${section.extraHint})` : ""}
                  </p>
                  <Badge variant="outline">
                    {section.pricedCount} of {section.totalCells} offered
                  </Badge>
                </div>
              ) : null}
              <Table>
                <caption className="sr-only">{captionParts.join(", ")}</caption>
                <TableHeader>
                  <TableRow className="border-outline bg-muted hover:bg-muted">
                    <TableHead
                      scope="col"
                      className="sticky left-0 z-10 h-auto border-r border-outline bg-muted px-4 py-2.5 text-caption text-text-muted font-normal"
                    >
                      {grid.rowHeader || "Option"}
                    </TableHead>
                    {grid.columns.map((column) => (
                      <TableHead
                        key={column.key}
                        scope="col"
                        className="h-auto px-4 py-2.5 text-right align-bottom"
                      >
                        <span
                          className="block text-body text-text-primary"
                          style={{ fontFamily: "var(--font-medium)" }}
                        >
                          {column.label}
                        </span>
                        {column.hint ? (
                          <span className="block text-caption text-text-muted font-normal">
                            {column.hint}
                          </span>
                        ) : null}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {section.rows.map(({ row, cells }) => {
                    const header = rowHeaderText(row);
                    return (
                      <TableRow key={row.key} className="group border-outline">
                        <th
                          scope="row"
                          className="sticky left-0 z-10 border-r border-outline bg-card px-4 py-2.5 text-left align-middle font-normal whitespace-nowrap group-hover:bg-muted"
                        >
                          <span
                            className="block text-body text-text-primary"
                            style={{ fontFamily: "var(--font-medium)" }}
                          >
                            {header.primary}
                          </span>
                          {header.secondary ? (
                            <span className="block text-caption text-text-muted">
                              {header.secondary}
                            </span>
                          ) : null}
                        </th>
                        {cells.map((cell, columnIndex) => {
                          const column = grid.columns[columnIndex]!;
                          if (!cell.offered) {
                            return (
                              <TableCell
                                key={column.key}
                                className="px-4 py-2.5 text-right align-middle text-caption text-text-muted whitespace-nowrap"
                              >
                                Not offered
                              </TableCell>
                            );
                          }
                          return (
                            <TableCell
                              key={column.key}
                              className="px-4 py-2.5 text-right align-middle tabular-nums whitespace-nowrap"
                            >
                              <span className="text-body text-text-primary">
                                {formatCellPrice(cell.priceMinor, listing)}
                              </span>
                              {cell.flag ? (
                                <span className="text-caption text-text-secondary mt-0.5 flex items-center justify-end gap-1">
                                  <TriangleAlert
                                    aria-hidden
                                    className="size-3.5 shrink-0"
                                    style={{ color: "var(--color-warning)" }}
                                  />
                                  Unusual price
                                  {cell.flag.range
                                    ? ` · Usually ${formatPhp(cell.flag.range.minMinor)} to ${formatPhp(cell.flag.range.maxMinor)} ${unitLine(listing)}`
                                    : ""}
                                </span>
                              ) : null}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          );
        })}
        {grid.unplacedCount > 0 ? (
          <p
            role="note"
            className="text-caption text-text-secondary border-outline m-0 flex items-center gap-1.5 border-t px-4 py-2.5"
          >
            <TriangleAlert
              aria-hidden
              className="size-3.5 shrink-0"
              style={{ color: "var(--color-warning)" }}
            />
            {grid.unplacedCount === 1
              ? "1 price could not be placed in the table."
              : `${grid.unplacedCount} prices could not be placed in the table.`}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

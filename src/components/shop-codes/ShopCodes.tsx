"use client";

import { useEffect, useState } from "react";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { listShopCodes } from "@/lib/api/shop-codes";
import type { StaffShopCode } from "@/lib/api/types";
import { useDesignPreview } from "@/lib/auth/design-preview";
import { useTestOperations } from "@/lib/auth/test-operations";
import { ManageCode } from "./ManageCode";
import { SignDownloads, signLabels } from "./SignDownloads";

const columns: DataTableColumn<StaffShopCode>[] = [
  {
    id: "shop",
    header: "Shop",
    alwaysVisible: true,
    className: "whitespace-normal [overflow-wrap:anywhere]",
    cell: (row) => <strong className="[overflow-wrap:anywhere]">{row.shopName}</strong>,
  },
  {
    id: "code",
    header: "Code",
    alwaysVisible: true,
    cell: (row) => <strong>{row.code}</strong>,
  },
  { id: "sign", header: "Sign", cell: (row) => signLabels[row.signStatus] },
  { id: "scans", header: "Scans this week", cell: (row) => row.stats.scansThisWeek },
  {
    id: "status",
    header: "Status",
    cell: (row) => (
      <span
        className={`inline-block rounded-field px-3 py-1 font-bold ${row.paused ? "bg-surface-variant text-text-secondary" : "bg-success/10 gg-sign-success"}`}
      >
        {row.paused ? "Paused" : "Active"}
      </span>
    ),
  },
];

export function ShopCodes({ role }: { role: "ops_admin" | "super_admin" }) {
  const preview = useDesignPreview();
  const fenced = useTestOperations();
  if (preview !== role || fenced) return notFound();
  return <Dashboard canEdit={role === "super_admin"} />;
}

function Dashboard({ canEdit }: { canEdit: boolean }) {
  const [rows, setRows] = useState<StaffShopCode[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<StaffShopCode | null>(null);
  const [filter, setFilter] = useState("All");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    listShopCodes().then(
      (result) => {
        if (active) setRows(result);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  function reload() {
    setSelected(null);
    setRows(null);
    setNotice("");
    setFailed(false);
    setAttempt((n) => n + 1);
  }

  if (failed)
    return (
      <ErrorState
        title="Could not load shop codes"
        body="Check your connection and access, then try again."
        action={<Button onClick={reload}>Try again</Button>}
      />
    );
  if (!rows) return <LoadingBlock label="Loading shop codes…" />;
  if (!rows.length)
    return (
      <EmptyState
        title="No shop codes yet"
        body="Codes appear here when shops are approved."
        action={<Button onClick={reload}>Refresh</Button>}
      />
    );

  const groups: Record<string, StaffShopCode[]> = {
    All: rows,
    "Sign installed": rows.filter((row) => row.signStatus === "installed"),
    "No sign yet": rows.filter((row) => row.signStatus !== "installed"),
  };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-text-secondary text-body m-0">
          One permanent code per shop. A code is never deleted or given to another shop by
          itself.
        </p>
        <SignDownloads />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter signs">
        {Object.entries(groups).map(([label, items]) => (
          <Button
            key={label}
            aria-pressed={filter === label}
            onClick={() => setFilter(label)}
            variant={filter === label ? "default" : "outline"}
            className="px-2 sm:px-4"
          >
            {label} {items.length}
          </Button>
        ))}
      </div>
      {notice && (
        <p role="status" className="text-body m-0">
          {notice}
        </p>
      )}
      <DataTable
        columns={columns}
        caption="Shop codes"
        className="bg-surface rounded-card"
        data={groups[filter]}
        pageSize={25}
        itemLabel="shops"
        getRowId={(row) => row.code}
        empty={
          <EmptyState
            title="No shops in this group"
            body="Choose All to see every code."
          />
        }
        rowActions={(row) => (
          <Button
            onClick={() => {
              setNotice("");
              setSelected(row);
            }}
            aria-label={`${canEdit ? "Manage" : "View sign for"} ${row.code}`}
          >
            {canEdit ? "Manage" : "View sign"}
          </Button>
        )}
      />
      <p className="text-body bg-success/10 m-0 rounded-field p-3">
        {canEdit
          ? "Manage a code to download the sign, pause the code or point it to a new shop if the owner moves or sells. The printed sign stays the same."
          : "View a sign to download the PDF or SVG. A Super Admin can change the code’s destination or status."}
      </p>
      {selected && (
        <ManageCode
          code={selected}
          shops={rows}
          canEdit={canEdit}
          onClose={() => setSelected(null)}
          onReload={reload}
          onSaved={(updated) => {
            setRows(rows.map((row) => (row.code === updated.code ? updated : row)));
            setSelected(null);
            setNotice(`Changes saved for ${updated.code}.`);
          }}
        />
      )}
    </div>
  );
}

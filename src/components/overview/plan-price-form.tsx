import { savePlanPrice } from "@/lib/overview-actions";

/** The monthly plan price, used only to show credits as rupees. */
export function PlanPriceForm({ price }: { price: number | null }) {
  return (
    <form action={savePlanPrice} className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Monthly plan price (₹)
        <input
          name="price"
          inputMode="decimal"
          defaultValue={price ?? ""}
          placeholder="e.g. 8500"
          className="h-8 w-32 rounded-md border bg-background px-2 text-sm text-foreground"
        />
      </label>
      <button type="submit" className="h-8 rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent hover:text-accent-foreground">
        Save
      </button>
    </form>
  );
}
